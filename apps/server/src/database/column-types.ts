/**
 * 跨数据库方言的列类型适配。
 *
 * MySQL 下大文本使用 LONGTEXT（单行可达 4GB，用于承载 2MB 的配置回传与实例覆盖文件）；
 * SQLite 只有 TEXT，因此按方言选择列类型。
 *
 * 实体装饰器在模块加载时求值，这里直接读 process.env；
 * main.ts 会在导入 AppModule 之前先加载 .env（dotenv/config），保证 .env 里的 DB_TYPE / DB_HOST 可见。
 */
const rawType = (process.env.DB_TYPE ?? '').trim().toLowerCase();
const isSqlite = rawType === 'sqlite' || rawType === 'sqlite3' || (!rawType && !process.env.DB_HOST);

export const LONG_TEXT: 'text' | 'longtext' = isSqlite ? 'text' : 'longtext';
