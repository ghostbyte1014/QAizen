/*
 * Copyright © 2026 Ghostbyte. All rights reserved.
 */

import type { QaizenAPI } from '@shared/types';

declare global {
  interface Window {
    qaizen: QaizenAPI;
  }
}

export {};
