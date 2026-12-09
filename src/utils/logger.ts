import type { LogEntry, LogLevel } from '../types/baking';

const LOG_STORAGE_KEY = 'bakelite_runtime_logs_v1';
const MAX_LOGS = 80;
const MAX_STORED_LENGTH = 64 * 1024;

function safeText(text: string, limit: number): string {
  return text.slice(0, limit)
    .replace(/\bBearer\s+[^\s,;"']+/gi, 'Bearer [redacted]')
    .replace(/\b(?:api[-_ ]?key|token|authorization|password|secret)["']?\s*[:=]\s*["']?[^\s,;"'&}]+/gi, '[redacted]')
    .replace(/\bsk-[\w-]+/g, '[redacted]');
}

function readEntries(): LogEntry[] {
  const raw = localStorage.getItem(LOG_STORAGE_KEY);
  if (!raw || raw.length > MAX_STORED_LENGTH) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.slice(0, MAX_LOGS).flatMap((item) => {
    if (!item || typeof item.id !== 'string' || typeof item.timestamp !== 'string' ||
        typeof item.module !== 'string' || typeof item.message !== 'string' ||
        !['INFO', 'WARN', 'ERROR'].includes(item.level)) return [];
    return [{ id: safeText(item.id, 64), timestamp: safeText(item.timestamp, 16),
      level: item.level, module: safeText(item.module, 48), message: safeText(item.message, 480) }];
  });
}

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
      this.entries = readEntries();
    } catch {
      this.entries = [];
    }
  }

  private persist(entry: LogEntry): void {
    try {
      if (typeof localStorage === 'undefined') return;
      let stored: LogEntry[];
      try { stored = readEntries(); } catch { stored = []; }
      const next = [entry, ...stored].slice(0, MAX_LOGS);
      while (next.length > 0) {
        const raw = JSON.stringify(next);
        if (raw.length <= MAX_STORED_LENGTH) {
          try {
            localStorage.setItem(LOG_STORAGE_KEY, raw);
            return;
          } catch (error) {
            if (!(error instanceof Error) || error.name !== 'QuotaExceededError') return;
          }
        }
        next.length = Math.floor(next.length / 2);
      }
    } catch {
      // Storage is optional.
    }
  }

  log(level: LogLevel, module: string, message: string, _meta?: string): LogEntry {
    // Opaque error bodies may contain credentials; never retain them.
    const entry: LogEntry = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowTimeStr(),
      level,
      module: safeText(module, 48),
      message: safeText(message, 480)
    };
    this.entries = [entry, ...this.entries].slice(0, MAX_LOGS);
    this.persist(entry);
    return { ...entry };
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
    return this.entries.map((entry) => ({ ...entry }));
  }

  clear(): void {
    this.entries = [];
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(LOG_STORAGE_KEY);
    } catch {
      // Storage is optional.
    }
  }
}

export const logger = new RuntimeLogger();
