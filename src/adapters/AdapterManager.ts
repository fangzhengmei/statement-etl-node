import { ICsvAdapter } from '../types';
import { AlipayAdapter } from './AlipayAdapter';
import { WechatAdapter } from './WechatAdapter';
import { BankAdapter } from './BankAdapter';

export class AdapterManager {
  private adapters: ICsvAdapter[] = [];

  constructor() {
    this.registerDefaultAdapters();
  }

  registerAdapter(adapter: ICsvAdapter): void {
    this.adapters.push(adapter);
  }

  registerAdapters(adapters: ICsvAdapter[]): void {
    this.adapters.push(...adapters);
  }

  detectAdapter(headers: string[]): ICsvAdapter | null {
    for (const adapter of this.adapters) {
      if (adapter.detect(headers)) {
        return adapter;
      }
    }
    return null;
  }

  getAdapterByType(sourceType: string): ICsvAdapter | null {
    return this.adapters.find(a => a.sourceType === sourceType) || null;
  }

  getAllAdapters(): ICsvAdapter[] {
    return [...this.adapters];
  }

  getSupportedTypes(): string[] {
    return this.adapters.map(a => a.sourceType);
  }

  private registerDefaultAdapters(): void {
    this.adapters = [
      new AlipayAdapter(),
      new WechatAdapter(),
      new BankAdapter(),
    ];
  }
}
