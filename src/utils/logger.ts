import type { LogEntry, LogLevel } from '../types/baking';

const LOG_STORAGE_KEY = 'bakelite_runtime_logs_v1';
const MAX_LOGS = 80;

function nowTimeStr(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

class RuntimeLogger {
  private entries: LogEntry[] = [];

  constructor() {
    this.loadFromStorage();
  }

  private loadFromStorage(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      const raw = localStorage.getItem(LOG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          this.entries = parsed.slice(0, MAX_LOGS);
        }
      }
    } catch {
      this.entries = [];
    }
  }

  private persist(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(LOG_STORAGE_KEY, JSON.stringify(this.entries));
    } catch {
      // 忽略无痕/配额异常
    }
  }

  log(level: LogLevel, module: string, message: string, meta?: string): LogEntry {
    const entry: LogEntry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowTimeStr(),
      level,
      module,
      message,
      meta
    };
    this.entries = [entry, ...this.entries].slice(0, MAX_LOGS);
    this.persist();
    return entry;
  }

  info(module: string, message: string, meta?: string): LogEntry {
    return this.log('INFO', module, message, meta);
  }

  warn(module: string, message: string, meta?: string): LogEntry {
    return this.log('WARN', module, message, meta);
  }

  error(module: string, message: string, meta?: string): LogEntry {
    return this.log('ERROR', module, message, meta);
  }

  getAll(): LogEntry[] {
    return [...this.entries];
  }

  clear(): void {
    this.entries = [];
    this.persist();
  }
}

export const logger = new RuntimeLogger();
