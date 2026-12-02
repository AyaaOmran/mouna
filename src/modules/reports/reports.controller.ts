import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { RequirePermission } from '../../common/decorators/require-permission.decorator.js';
import type { AuthenticatedRequestUser } from '../../common/guards/jwt-auth.guard.js';
import { DashboardService } from './dashboard.service.js';
import { ReportsService } from './reports.service.js';
import { GrandmaDuesReportQuery, ReportRangeQuery, SalesReportQuery } from './dto/report-range.query.js';

@ApiTags('Admin - Dashboard')
@ApiBearerAuth()
@Controller('admin')
export class ReportsController {
  constructor(
    private readonly dashboard: DashboardService,
    private readonly reports: ReportsService,
  ) {}

  @Get('dashboard')
  @RequirePermission('dashboard.view_stats', 'dashboard.view_attention_orders', 'dashboard.view_upcoming_deliveries')
  @ApiOperation({ operationId: 'adminGetDashboard', summary: 'Dashboard home' })
  @ApiResponse({ status: 200, description: 'Dashboard.' })
  @ApiResponse({ status: 401, description: 'Unauthorized.' })
  @ApiResponse({ status: 403, description: 'Forbidden.' })
  dashboardHome(@Req() request: Request & { user: AuthenticatedRequestUser }) {
    return this.dashboard.get(request.user);
  }

  @Get('reports/sales')
  @RequirePermission('reports.orders_sales')
  @ApiOperation({ operationId: 'adminSalesReport', summary: 'Orders and sales report' })
  @ApiResponse({ status: 200, description: 'Report.' })
  sales(@Query() query: SalesReportQuery) {
    return this.reports.sales(query);
  }

  @Get('reports/subscriptions')
  @RequirePermission('reports.subscriptions')
  @ApiOperation({ operationId: 'adminSubscriptionsReport', summary: 'Subscriptions report' })
  @ApiResponse({ status: 200, description: 'Report.' })
  subscriptions(@Query() query: ReportRangeQuery) {
    return this.reports.subscriptions(query);
  }

  @Get('reports/grandma-dues')
  @RequirePermission('reports.grandma_dues')
  @ApiOperation({ operationId: 'adminGrandmaDuesReport', summary: 'Grandma dues report' })
  @ApiResponse({ status: 200, description: 'Report.' })
  @ApiResponse({ status: 409, description: 'Conflict.' })
  grandmaDues(@Query() query: GrandmaDuesReportQuery) {
    return this.reports.grandmaDues(query);
  }
}
