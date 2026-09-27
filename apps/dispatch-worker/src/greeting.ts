import { Context, Effect, Layer } from 'effect'

export class Greeter extends Context.Service<Greeter, {
  greet: Effect.Effect<string>
}>()('dispatch-worker/Greeter') {
  static readonly layer = Layer.succeed(Greeter, Greeter.of({ greet: Effect.succeed('hello') }))
}
