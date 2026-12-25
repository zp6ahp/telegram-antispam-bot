// @ts-check
import { handleSystemGet, handleSystemPut } from './handlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** @param {Request} req */
export async function GET(req) {
  return handleSystemGet(req);
}

/** @param {Request} req */
export async function PUT(req) {
  return handleSystemPut(req);
}
