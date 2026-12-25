// @ts-check
import { handleAdsGet, handleAdsPost, handleAdsPut, handleAdsDelete } from '@/lib/ads/api-handlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** @param {Request} req */
export async function GET(req) {
  return handleAdsGet(req);
}

/** @param {Request} req */
export async function POST(req) {
  return handleAdsPost(req);
}

/** @param {Request} req */
export async function PUT(req) {
  return handleAdsPut(req);
}

/** @param {Request} req */
export async function DELETE(req) {
  return handleAdsDelete(req);
}
