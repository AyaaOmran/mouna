import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { User, UserStatus } from '../../modules/identity/entities/user.entity.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

export interface AuthenticatedRequestUser {
  id: number;
  role: string;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | undefined>; user?: AuthenticatedRequestUser }>();
    const authorization = request.headers.authorization;
    if (!authorization?.startsWith('Bearer ')) throw this.unauthorized();

    const token = authorization.slice('Bearer '.length).trim();
    if (!token) throw this.unauthorized();

    let payload: { sub?: number | string };
    try {
      payload = this.jwtService.verify<{ sub?: number | string }>(token, {
        secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
        algorithms: ['HS256'],
      });
    } catch {
      throw this.unauthorized();
    }

    if (payload.sub === undefined || payload.sub === null) throw this.unauthorized();

    const user = await this.userRepository.findOne({
      where: { id: Number(payload.sub) },
    });
    if (!user || user.status === UserStatus.DISABLED) throw this.unauthorized();

    request.user = { id: user.id, role: user.role };
    return true;
  }

  private unauthorized(): UnauthorizedException {
    return new UnauthorizedException({
      code: 'UNAUTHORIZED',
      message: 'تسجيل الدخول مطلوب',
    });
  }
}
