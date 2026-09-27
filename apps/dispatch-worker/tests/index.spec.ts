import { describe, expect, it } from 'vitest'
import worker from '../src/index.js'

describe('dispatch worker', () => {
  it('responds with hello', async () => {
    const response = await worker.fetch(new Request('https://dispatch.example/'))

    expect(response.status).toBe(200)
    expect(await response.text()).toBe('hello')
  })
})
