import {formatStreamFault} from '../src/streamFault';

test('tells the user to renew when the playlist link is rejected', () => {
  const message = formatStreamFault(
    {httpStatus: 403, errorCode: 'ERROR_CODE_IO_BAD_HTTP_STATUS', network: false},
    'Japanese',
  );
  expect(message.renew).toBe(true);
  expect(message.headline).toContain('契約を更新');
  expect(message.detail).toBe('HTTP 403 · ERROR_CODE_IO_BAD_HTTP_STATUS');
});

test('uses the same renew message for an expired English playlist', () => {
  for (const httpStatus of [401, 402, 403, 410]) {
    const message = formatStreamFault(
      {httpStatus, errorCode: null, network: false},
      'English',
    );
    expect(message.renew).toBe(true);
    expect(message.headline).toContain('Renew');
    expect(message.detail).toBe(`HTTP ${httpStatus}`);
  }
});

test('says the link did not respond for network and server failures', () => {
  expect(
    formatStreamFault(
      {httpStatus: null, errorCode: null, network: true},
      'English',
    ).headline,
  ).toContain('did not respond');
  expect(
    formatStreamFault(
      {
        httpStatus: null,
        errorCode: 'ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT',
        network: false,
      },
      'Japanese',
    ).headline,
  ).toContain('接続できません');
  expect(
    formatStreamFault(
      {httpStatus: 502, errorCode: null, network: false},
      'English',
    ).detail,
  ).toBe('HTTP 502');
});

test('keeps other playback failures specific and free of addresses', () => {
  const message = formatStreamFault(
    {
      httpStatus: 404,
      errorCode: 'ERROR_CODE_IO_BAD_HTTP_STATUS',
      network: false,
    },
    'English',
  );
  expect(message.renew).toBe(false);
  expect(message.headline).toBe('IPTV playback failed.');
  expect(message.detail).not.toMatch(/https?:\/\//);
});
