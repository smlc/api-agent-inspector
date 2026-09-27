import http from 'node:http'

export interface RecordedDispatchRequest {
  method: string
  url: string
  authorization: string | null
  body: any
}

export const fakeDispatchWorkerPort = 3999

class FakeDispatchWorker {
  requests: RecordedDispatchRequest[] = []
  statusCode = 202

  #server: http.Server | null = null

  async start() {
    if (this.#server) {
      return
    }

    this.#server = http.createServer((request, response) => {
      let raw = ''
      request.on('data', (chunk) => {
        raw += chunk
      })
      request.on('end', () => {
        this.requests.push({
          method: request.method ?? '',
          url: request.url ?? '',
          authorization: request.headers.authorization ?? null,
          body: raw ? JSON.parse(raw) : null,
        })

        response.statusCode = this.statusCode
        response.setHeader('content-type', 'application/json')
        response.end(JSON.stringify({ accepted: this.statusCode === 202 }))
      })
    })

    await new Promise<void>((resolve, reject) => {
      this.#server!.listen(fakeDispatchWorkerPort, '127.0.0.1', resolve).once('error', reject)
    })
  }

  async stop() {
    if (!this.#server) {
      return
    }

    await new Promise<void>((resolve, reject) => {
      this.#server!.close((error) => (error ? reject(error) : resolve()))
    })
    this.#server = null
  }

  reset() {
    this.requests = []
    this.statusCode = 202
  }
}

export const fakeDispatchWorker = new FakeDispatchWorker()
