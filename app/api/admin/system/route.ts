import { handleSystemGet, handleSystemPut } from './handlers';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  return handleSystemGet(req);
}
export async function PUT(req: Request) {
  return handleSystemPut(req);
}
