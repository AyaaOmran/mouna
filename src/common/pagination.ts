export function pageResult<T>(data: T[], page: number, limit: number, total: number) {
  return { data, meta: { page, limit, total, total_pages: Math.ceil(total / limit) } };
}
