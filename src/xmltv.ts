import {XMLParser} from 'fast-xml-parser';
import {copy, type UiLanguage} from './copy';

/**
 * XMLTV reader aligned with KonomiTV's XmltvEpg parser:
 * channel id prefixes, XMLTV timestamps, and ja/en display text.
 */

export type ChannelType = 'GR' | 'BS' | 'CS' | 'SKY' | 'BS4K';

export type GuideLanguage = UiLanguage;

const CHANNEL_TYPE_ORDER: ChannelType[] = ['GR', 'BS', 'CS', 'SKY', 'BS4K'];
const XMLTV_REQUEST_TIMEOUT_MS = 30_000;

export interface XmltvDownloadProgress {
  loadedBytes: number;
  totalBytes: number | null;
}

export interface GuideProgram {
  id: string;
  channelId: string;
  title: string;
  description: string;
  genre: string;
  startMs: number;
  endMs: number;
}

export interface GuideChannel {
  id: string;
  name: string;
  type: ChannelType;
  number: string;
  programs: GuideProgram[];
  iconUrl?: string;
  liveInputId?: string;
  liveChannelId?: string;
}

export interface XmltvGuide {
  channels: GuideChannel[];
  earliestMs: number;
  latestMs: number;
  channelTypes: ChannelType[];
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  textNodeName: '#text',
  trimValues: true,
  parseTagValue: false,
  parseAttributeValue: false,
  isArray: name =>
    name === 'channel' ||
  name === 'icon' ||
    name === 'programme' ||
    name === 'display-name' ||
    name === 'title' ||
    name === 'desc' ||
    name === 'category',
});

export type EnglishTranslator = (
  texts: readonly string[],
) => Promise<{
  translations: ReadonlyMap<string, string>;
  failedCount: number;
}>;

export function parseXmltv(
  xml: string,
  language: GuideLanguage = 'Japanese',
  translations: ReadonlyMap<string, string> = new Map(),
): XmltvGuide {
  const document = parseDocument(xml);
  const tv = document.tv;
  if (tv === undefined || tv === null || typeof tv !== 'object') {
    throw new Error('XMLTV document does not contain programmes.');
  }

  const root = tv as Record<string, unknown>;
  const channelsById = new Map<string, {name: string; iconUrl?: string; programs: GuideProgram[]}>();
  const channelOrder: string[] = [];

  for (const element of asArray(root.channel)) {
    if (!isRecord(element)) {
      continue;
    }
    const channelId = stringAttr(element, '@_id');
    if (channelId === '' || channelsById.has(channelId)) {
      continue;
    }
    const name = childText(element, 'display-name', language, translations);
    let iconUrl: string | undefined;
    for (const icon of asArray(element.icon)) {
      if (!isRecord(icon)) continue;
      const candidate = stringAttr(icon, '@_src').trim();
      if (/^https?:\/\//i.test(candidate)) {
        iconUrl = candidate;
        break;
      }
    }
    channelsById.set(channelId, {
      name: name !== '' ? name : channelId,
      iconUrl,
      programs: [],
    });
    channelOrder.push(channelId);
  }

  let earliestMs = Number.POSITIVE_INFINITY;
  let latestMs = Number.NEGATIVE_INFINITY;
  let programIndex = 0;

  for (const element of asArray(root.programme)) {
    if (!isRecord(element)) {
      continue;
    }
    const channelId = stringAttr(element, '@_channel');
    const startMs = parseXmltvTime(stringAttr(element, '@_start'));
    const endMs = parseXmltvTime(stringAttr(element, '@_stop'));
    if (channelId === '' || startMs === null || endMs === null) {
      continue;
    }
    if (endMs <= startMs) {
      continue;
    }

    let channel = channelsById.get(channelId);
    if (channel === undefined) {
      channel = {name: channelId, programs: []};
      channelsById.set(channelId, channel);
      channelOrder.push(channelId);
    }

    programIndex += 1;
    const title = childText(element, 'title', language, translations);
    const description = childText(element, 'desc', language, translations);
    channel.programs.push({
      id: `xmltv-${programIndex}`,
      channelId: `xmltv:${channelId}`,
      title: title !== '' ? title : emptyTitle(language),
      description,
      genre: childText(element, 'category', language, translations),
      startMs,
      endMs,
    });

    if (startMs < earliestMs) {
      earliestMs = startMs;
    }
    if (endMs > latestMs) {
      latestMs = endMs;
    }
  }

  if (channelOrder.length === 0 || Number.isFinite(earliestMs) === false) {
    throw new Error('XMLTV document does not contain programmes.');
  }

  const channels: GuideChannel[] = [];
  const countByType = new Map<ChannelType, number>();
  for (const channelId of channelOrder) {
    const channel = channelsById.get(channelId);
    if (channel === undefined) {
      continue;
    }
    const type = classifyChannel(channelId);
    const number = (countByType.get(type) ?? 0) + 1;
    countByType.set(type, number);
    channel.programs.sort((a, b) => a.startMs - b.startMs);
    channels.push({
      id: `xmltv:${channelId}`,
      name: channel.name,
      type,
      number: String(number),
      programs: channel.programs,
      ...(channel.iconUrl !== undefined ? {iconUrl: channel.iconUrl} : {}),
    });
  }

  const channelTypes = CHANNEL_TYPE_ORDER.filter(
    type => (countByType.get(type) ?? 0) > 0,
  );

  return {
    channels,
    earliestMs,
    latestMs,
    channelTypes,
  };
}

export async function fetchXmltvGuide(
  url: string,
  language: GuideLanguage = 'Japanese',
  onXml?: (xml: string) => void,
  onServerTime?: (serverTimeMs: number) => void,
  translator?: EnglishTranslator,
  onTranslationFailure?: (failedCount: number) => void,
  signal?: AbortSignal,
  onDownloadProgress?: (progress: XmltvDownloadProgress) => void,
): Promise<XmltvGuide> {
  if (url.trim() === '') {
    throw new Error('XMLTV EPG URL is not set.');
  }
  const controller = new AbortController();
  const reportDownloadProgress = onDownloadProgress;
  const xhr =
    onDownloadProgress === undefined ? null : new XMLHttpRequest();
  if (signal?.aborted) {
    throw new Error('XMLTV EPG request was cancelled.');
  }
  let rejectCancellation!: (reason?: unknown) => void;
  const cancellation = new Promise<never>((_resolve, reject) => {
    rejectCancellation = reject;
  });
  const abortRequest = () => controller.abort();
  const cancelRequest = () => {
    rejectCancellation(new Error('XMLTV EPG request was cancelled.'));
    abortRequest();
    xhr?.abort();
  };
  signal?.addEventListener('abort', cancelRequest, {once: true});
  let rejectTimeout!: (reason?: unknown) => void;
  const timedOut = new Promise<never>((_resolve, reject) => {
    rejectTimeout = reject;
  });
  const timeout = setTimeout(() => {
    rejectTimeout(
      new Error(
        `XMLTV EPG request timed out after ${XMLTV_REQUEST_TIMEOUT_MS}ms.`,
      ),
    );
    abortRequest();
    xhr?.abort();
  }, XMLTV_REQUEST_TIMEOUT_MS);
  const waitForRequest = <T>(request: Promise<T>) =>
    Promise.race([request, cancellation, timedOut]);
  try {
    const response = await waitForRequest(
      xhr === null
        ? fetch(url, {signal: controller.signal}).then(result => ({
            ok: result.ok,
            status: result.status,
            dateHeader: result.headers?.get('Date') ?? null,
            text: () => result.text(),
          }))
        : new Promise<{
            ok: boolean;
            status: number;
            dateHeader: string | null;
            text: () => Promise<string>;
          }>((resolve, reject) => {
            let loadedBytes = 0;
            let totalBytes: number | null = null;
            xhr.open('GET', url, true);
            xhr.responseType = 'text';
            xhr.onprogress = event => {
              loadedBytes = event.loaded;
              totalBytes =
                event.lengthComputable && event.total > 0
                  ? event.total
                  : null;
              reportDownloadProgress?.({
                loadedBytes,
                totalBytes,
              });
            };
            xhr.onerror = () => reject(new Error('Failed to fetch XMLTV EPG.'));
            xhr.onabort = () =>
              reject(new Error('XMLTV EPG request was cancelled.'));
            xhr.onload = () => {
              if (totalBytes !== null) {
                loadedBytes = totalBytes;
              }
              reportDownloadProgress?.({
                loadedBytes,
                totalBytes,
              });
              resolve({
                ok: xhr.status >= 200 && xhr.status < 300,
                status: xhr.status,
                dateHeader: xhr.getResponseHeader('Date'),
                text: async () => xhr.responseText,
              });
            };
            xhr.send();
          }),
    );
    if (response.ok === false) {
      throw new Error(`Failed to fetch XMLTV EPG. (HTTP ${response.status})`);
    }
    const serverTime = response.dateHeader;
    if (serverTime !== null) {
      const serverTimeMs = Date.parse(serverTime);
      if (Number.isFinite(serverTimeMs)) {
        onServerTime?.(serverTimeMs);
      }
    }
    const xml = await waitForRequest(response.text());
    onXml?.(xml);
    if (onDownloadProgress !== undefined) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    return parseXmltvForLanguage(
      xml,
      language,
      translator,
      onTranslationFailure,
    );
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', cancelRequest);
  }
}

export async function parseXmltvForLanguage(
  xml: string,
  language: GuideLanguage,
  translator?: EnglishTranslator,
  onTranslationFailure?: (failedCount: number) => void,
): Promise<XmltvGuide> {
  if (language !== 'English' || translator === undefined) {
    return parseXmltv(xml, language);
  }

  const texts = collectEnglishFallbacks(parseDocument(xml));
  if (texts.length === 0) {
    return parseXmltv(xml, language);
  }
  const result = await translator(texts);
  if (result.failedCount > 0) {
    onTranslationFailure?.(result.failedCount);
  }
  return parseXmltv(xml, language, result.translations);
}

/**
 * XMLTV channel id prefixes used by KonomiTV.
 * Ids that do not match a known prefix are grouped as SKY.
 */
export function classifyChannel(channelId: string): ChannelType {
  if (channelId === 'bs01') {
    return 'BS4K';
  }
  if (
    channelId.startsWith('gd') ||
    channelId.startsWith('gx') ||
    channelId === 'tokyo_mx2' ||
    channelId === 'kbs'
  ) {
    return 'GR';
  }
  if (
    channelId.startsWith('bs') ||
    channelId.startsWith('nhk_bs') ||
    channelId.startsWith('wowow') ||
    channelId === 'dlife'
  ) {
    return 'BS';
  }
  if (channelId.startsWith('cs') || channelId.startsWith('jp')) {
    return 'CS';
  }
  return 'SKY';
}

export function parseXmltvTime(value: string): number | null {
  const matched =
    /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})?(?:\s*([+-]\d{4}|Z))?$/.exec(
      value.trim(),
    );
  if (matched === null) {
    return null;
  }
  const year = Number(matched[1]);
  const month = Number(matched[2]);
  const day = Number(matched[3]);
  const hour = Number(matched[4]);
  const minute = Number(matched[5]);
  const second = Number(matched[6] ?? '00');
  const timezone = matched[7] ?? '+0000';
  const probe = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day ||
    probe.getUTCHours() !== hour ||
    probe.getUTCMinutes() !== minute ||
    probe.getUTCSeconds() !== second
  ) {
    return null;
  }
  let offsetMinutes = 0;
  if (timezone !== 'Z') {
    const sign = timezone.startsWith('-') ? -1 : 1;
    offsetMinutes =
      sign * (Number(timezone.slice(1, 3)) * 60 + Number(timezone.slice(3, 5)));
  }
  return probe.getTime() - offsetMinutes * 60 * 1000;
}

function emptyTitle(language: GuideLanguage): string {
  return copy(language).noProgramTitle;
}

function childText(
  parent: Record<string, unknown>,
  tagName: string,
  language: GuideLanguage,
  translations: ReadonlyMap<string, string>,
): string {
  const preferred =
    language === 'English' ? ['en', 'eng'] : ['ja', 'jp', 'jpn'];
  let fallbackWithoutLang = '';
  let fallbackFirst = '';
  for (const child of asArray(parent[tagName])) {
    const text = nodeText(child);
    if (text === '') {
      continue;
    }
    if (fallbackFirst === '') {
      fallbackFirst = text;
    }
    const lang = nodeLang(child);
    if (lang === '') {
      if (fallbackWithoutLang === '') {
        fallbackWithoutLang = text;
      }
      continue;
    }
    const primary = lang.split('-')[0];
    if (preferred.includes(primary) || preferred.includes(lang)) {
      return text;
    }
  }
  const fallback = fallbackWithoutLang !== '' ? fallbackWithoutLang : fallbackFirst;
  return language === 'English'
    ? translations.get(fallback) ?? fallback
    : fallback;
}

function collectEnglishFallbacks(document: Record<string, unknown>): string[] {
  const tv = document.tv;
  if (!isRecord(tv)) {
    throw new Error('XMLTV document does not contain programmes.');
  }
  const candidates = new Set<string>();
  for (const element of asArray(tv.channel)) {
    if (!isRecord(element)) {
      continue;
    }
    const text = childText(element, 'display-name', 'English', new Map());
    if (containsJapanese(text)) {
      candidates.add(text);
    }
  }
  for (const element of asArray(tv.programme)) {
    if (!isRecord(element)) {
      continue;
    }
    for (const field of ['title', 'desc', 'category']) {
      const text = childText(element, field, 'English', new Map());
      if (containsJapanese(text)) {
        candidates.add(text);
      }
    }
  }
  return [...candidates];
}

function containsJapanese(value: string): boolean {
  return /[\u3040-\u30ff\u3400-\u9fff]/.test(value);
}

function parseDocument(xml: string): Record<string, unknown> {
  try {
    return parser.parse(xml.replace(/^\uFEFF/, '')) as Record<string, unknown>;
  } catch {
    throw new Error('XMLTV document is not valid XML.');
  }
}

function asArray(value: unknown): unknown[] {
  if (value === undefined || value === null) {
    return [];
  }
  return Array.isArray(value) ? value : [value];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringAttr(element: Record<string, unknown>, name: string): string {
  const value = element[name];
  if (typeof value === 'string') {
    return value.trim();
  }
  if (typeof value === 'number') {
    return String(value);
  }
  return '';
}

function nodeText(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node).trim();
  }
  if (isRecord(node)) {
    const text = node['#text'];
    if (typeof text === 'string' || typeof text === 'number') {
      return String(text).trim();
    }
  }
  return '';
}

function nodeLang(node: unknown): string {
  if (!isRecord(node)) {
    return '';
  }
  const lang = node['@_lang'];
  if (typeof lang === 'string') {
    return lang.trim().toLowerCase();
  }
  return '';
}
