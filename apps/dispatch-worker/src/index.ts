import { Effect, ManagedRuntime } from 'effect'
import { Greeter } from './greeting.js'

const runtime = ManagedRuntime.make(Greeter.layer)

const sayHello = Effect.fn('sayHello')(function* (request: Request) {
  yield* Effect.logInfo(`handling ${request.method} ${request.url}`)
  const greeter = yield* Greeter
  const body = yield* greeter.greet
  return new Response(body, { status: 200 })
})

export default {
  fetch: (request: Request): Promise<Response> =>
    runtime.runPromise(sayHello(request)).catch(() => new Response('internal server error', { status: 500 })),
}
