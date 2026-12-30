// 必须在导入 AppModule（及其实体、配置）之前加载 .env：
// 实体装饰器会依据 DB_TYPE / DB_HOST 选择列类型，早于 NestJS ConfigModule 的加载时机。
import { config } from 'dotenv';

config({ quiet: true });
