import { handleAdsGet, handleAdsPost, handleAdsPut, handleAdsDelete } from '@/lib/ads/api-handlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** @param {Request} req */
export async function GET(req: Request) {
  return handleAdsGet(req);
}

/** @param {Request} req */
export async function POST(req: Request) {
  return handleAdsPost(req);
}

/** @param {Request} req */
export async function PUT(req: Request) {
  return handleAdsPut(req);
}

/** @param {Request} req */
export async function DELETE(req: Request) {
  return handleAdsDelete(req);
}
