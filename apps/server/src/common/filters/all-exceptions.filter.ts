import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = '服务器内部错误';
    let error = 'Internal Server Error';

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const record = body as Record<string, unknown>;
        message = Array.isArray(record.message) ? (record.message as string[]).join('；') : String(record.message ?? message);
        error = String(record.error ?? exception.name);
      }
    } else if (exception && typeof exception === 'object' && !(exception instanceof Error) && typeof (exception as { status?: unknown }).status === 'number') {
      // body-parser 等中间件抛出的 http-errors（如 413 Payload Too Large）：按 4xx 返回，不当作 500，也不泄露内部堆栈
      const httpError = exception as { status: number; message?: string; type?: string; expose?: boolean };
      status = httpError.status;
      if (status === HttpStatus.PAYLOAD_TOO_LARGE || httpError.type === 'entity.too.large') {
        message = '请求体过大（上限 16 MB）；Excel 工作簿本身不能超过 8 MB';
        error = 'Payload Too Large';
      } else {
        message = httpError.expose && httpError.message ? httpError.message : '请求处理失败';
        error = HttpStatus[status] ?? 'Error';
      }
    } else if (exception instanceof Error) {
      // 5xx 只在服务端日志记录详细堆栈，响应中返回通用文案，避免向客户端泄露 SQL / 连接串等内部信息
      this.logger.error(exception.message, exception.stack);
    }

    response.status(status).json({ statusCode: status, message, error });
  }
}
