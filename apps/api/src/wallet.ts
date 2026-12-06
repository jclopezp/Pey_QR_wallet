import type { Qr, WalletPass } from '@buzzqr/shared';
export interface WalletProvider {
  createPass(qr: Qr, businessName: string, platform: 'apple' | 'google'): WalletPass;
}
export class MockWalletProvider implements WalletProvider {
  createPass(qr: Qr, businessName: string, platform: 'apple' | 'google'): WalletPass {
    return { provider: 'mock', platform, businessName, qr };
  }
}
