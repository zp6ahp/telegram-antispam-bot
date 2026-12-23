import { handleSystemGet, handleSystemPut } from './handlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req) {
  return handleSystemGet(req);
}

export async function PUT(req) {
  return handleSystemPut(req);
}
