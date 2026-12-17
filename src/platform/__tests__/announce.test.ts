import { AccessibilityInfo } from 'react-native';

import { announce } from '../announce';

const announceMock = AccessibilityInfo.announceForAccessibilityWithOptions as unknown as {
  mockClear: () => void;
  mock: { calls: unknown[] };
};

describe('announce', () => {
  beforeEach(() => {
    announceMock.mockClear();
  });

  it('queues the message behind current speech', () => {
    announce('Could not send');
    expect(announceMock).toHaveBeenCalledWith('Could not send', { queue: true });
  });

  it('skips empty messages', () => {
    announce('');
    announce('   ');
    expect(announceMock).not.toHaveBeenCalled();
  });
});
