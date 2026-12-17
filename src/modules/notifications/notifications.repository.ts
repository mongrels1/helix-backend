import { Injectable } from '@nestjs/common';
import { Notification, NotificationPreference, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';

@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByUser(
    userId: string,
    page: number,
    limit: number,
  ): Promise<[Notification[], number]> {
    const where = { userId, deletedAt: null };
    const skip = (page - 1) * limit;
    const [notifications, total] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.notification.count({ where }),
    ]);
    return [notifications, total];
  }

  async findById(id: string): Promise<Notification | null> {
    return this.prisma.notification.findUnique({ where: { id } });
  }

  async create(dto: CreateNotificationDto): Promise<Notification> {
    return this.prisma.notification.create({
      data: {
        userId: dto.userId,
        title: dto.title,
        body: dto.body,
        channel: dto.channel,
        metadata: dto.metadata as Prisma.InputJsonValue | undefined,
      },
    });
  }

  async markRead(id: string): Promise<Notification> {
    return this.prisma.notification.update({
      where: { id },
      data: { status: 'READ', readAt: new Date() },
    });
  }

  async softDelete(id: string): Promise<void> {
    await this.prisma.notification.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  /** "Clear read" / "Clear all": soft-delete this person's alerts. */
  async softDeleteForUser(userId: string, onlyRead: boolean): Promise<number> {
    const res = await this.prisma.notification.updateMany({
      where: { userId, deletedAt: null, ...(onlyRead ? { status: 'READ' as const } : {}) },
      data: { deletedAt: new Date() },
    });
    return res.count;
  }

  /** Read alerts older than `days` go away by themselves so the list doesn't pile up. */
  async softDeleteOldRead(userId: string, days: number): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { userId, deletedAt: null, status: 'READ', createdAt: { lt: new Date(Date.now() - days * 86_400_000) } },
      data: { deletedAt: new Date() },
    });
  }

  async getUnreadCount(userId: string): Promise<number> {
    return this.prisma.notification.count({
      where: { userId, status: 'UNREAD', deletedAt: null },
    });
  }

  async getPreferences(userId: string): Promise<NotificationPreference> {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
  }

  async updatePreferences(
    userId: string,
    dto: UpdatePreferencesDto,
  ): Promise<NotificationPreference> {
    return this.prisma.notificationPreference.upsert({
      where: { userId },
      create: { userId, ...dto },
      update: dto,
    });
  }
}
