/** Минимальная заглушка next/server для node:test без Next.js рантайма. */
export class NextResponse {
  constructor(body, init = {}) {
    this.body = body;
    this.status = init.status || 200;
    this.headers = new Headers(init.headers || {});
  }

  static json(body, init = {}) {
    return new NextResponse(body, init);
  }

  async json() {
    return this.body;
  }
}
