import { handleAdsGet, handleAdsPost, handleAdsPut, handleAdsDelete } from '@/lib/ads/api-handlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  return handleAdsGet(req);
}

export async function POST(req) {
  return handleAdsPost(req);
}

export async function PUT(req) {
  return handleAdsPut(req);
}

export async function DELETE(req) {
  return handleAdsDelete(req);
}
