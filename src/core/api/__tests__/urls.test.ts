import {
  cleartextAckStorageKey,
  cleartextOrigin,
  isCleartext,
  lastUsernameStorageKey,
  normalizeBaseUrl,
  serverHost,
} from '../urls';

describe('normalizeBaseUrl', () => {
  it('adds https:// when the scheme is missing', () => {
    expect(normalizeBaseUrl('octop.lan:8088')).toBe('https://octop.lan:8088');
  });

  it('preserves an explicit http scheme for LAN servers', () => {
    expect(normalizeBaseUrl('http://192.168.1.10:8088')).toBe('http://192.168.1.10:8088');
  });

  it('preserves an explicit http scheme and port for public IP servers', () => {
    expect(normalizeBaseUrl('http://203.0.113.10:8088')).toBe('http://203.0.113.10:8088');
  });

  it('strips trailing slash, path, query, and hash', () => {
    expect(normalizeBaseUrl('https://example.com/octop/dashboard?x=1#chat/')).toBe(
      'https://example.com',
    );
  });

  it('strips embedded username and password', () => {
    expect(normalizeBaseUrl('http://alice:secret@192.168.1.10:8088/path')).toBe(
      'http://192.168.1.10:8088',
    );
  });

  it('trims surrounding whitespace', () => {
    expect(normalizeBaseUrl('  https://example.com  ')).toBe('https://example.com');
  });

  it('rejects empty and blank input', () => {
    expect(() => normalizeBaseUrl('')).toThrow('empty URL');
    expect(() => normalizeBaseUrl('   ')).toThrow('empty URL');
  });

  it('rejects unparsable input', () => {
    expect(() => normalizeBaseUrl('https://')).toThrow('invalid URL');
  });
});

describe('isCleartext', () => {
  it('detects http', () => {
    expect(isCleartext('http://10.0.0.2:8088')).toBe(true);
  });

  it('passes https', () => {
    expect(isCleartext('https://octop.example.com')).toBe(false);
  });
});

describe('cleartextOrigin', () => {
  it('keeps scheme host and port', () => {
    expect(cleartextOrigin('http://10.0.0.2:8088')).toBe('http://10.0.0.2:8088');
    expect(cleartextAckStorageKey('http://10.0.0.2:8088')).toBe(
      'octop.cleartextAck.http___10.0.0.2_8088',
    );
  });
});

describe('serverHost', () => {
  it('returns the host with its port', () => {
    expect(serverHost('http://192.168.1.10:8088')).toBe('192.168.1.10:8088');
    expect(serverHost('https://example.com')).toBe('example.com');
  });

  it('falls back to the input when it cannot be parsed', () => {
    expect(serverHost('not a url')).toBe('not a url');
  });
});

describe('lastUsernameStorageKey', () => {
  it('keys each server separately with secure-store-safe characters', () => {
    const a = lastUsernameStorageKey('https://example.com');
    const b = lastUsernameStorageKey('http://192.168.1.10:8088');
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9._-]+$/);
    expect(b).toMatch(/^[A-Za-z0-9._-]+$/);
  });
});
