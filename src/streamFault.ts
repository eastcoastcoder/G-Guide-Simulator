import {copy, type UiLanguage} from './copy';

export interface StreamFault {
  httpStatus: number | null;
  errorCode: string | null;
  network: boolean;
}

const RENEW_STATUS = new Set([401, 402, 403, 410]);

const NETWORK_ERROR_CODES = new Set([
  'ERROR_CODE_IO_NETWORK_CONNECTION_FAILED',
  'ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT',
  'ERROR_CODE_IO_UNSPECIFIED',
]);

export function isNetworkErrorCode(errorCode: string | null): boolean {
  return errorCode !== null && NETWORK_ERROR_CODES.has(errorCode);
}

export function formatStreamFault(
  fault: StreamFault,
  language: UiLanguage,
): {headline: string; detail: string; renew: boolean} {
  const strings = copy(language);
  const renew =
    fault.httpStatus !== null && RENEW_STATUS.has(fault.httpStatus);
  const unreachable =
    !renew &&
    (fault.network ||
      isNetworkErrorCode(fault.errorCode) ||
      fault.httpStatus === 408 ||
      (fault.httpStatus !== null && fault.httpStatus >= 500));
  const detailParts: string[] = [];
  if (fault.httpStatus !== null) {
    detailParts.push(`HTTP ${fault.httpStatus}`);
  }
  if (fault.errorCode !== null && fault.errorCode.trim() !== '') {
    detailParts.push(fault.errorCode.trim());
  }
  return {
    headline: renew
      ? strings.streamRenew
      : unreachable
        ? strings.streamUnreachable
        : strings.streamFailed,
    detail: detailParts.join(' · '),
    renew,
  };
}
