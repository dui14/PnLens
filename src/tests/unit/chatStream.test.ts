import { describe, expect, it, vi } from 'vitest'
import { createChatEventStream } from '@/lib/ai/chatStream'

async function readAll(stream: ReadableStream<Uint8Array>): Promise<string[]> {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  const chunks: string[] = []
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(decoder.decode(value))
  }
  return chunks
}

describe('createChatEventStream', () => {
  it('emits one error event and ends when the run rejects with fetch failed', async () => {
    const onUnhandled = vi.fn()
    const stream = createChatEventStream(async () => {
      throw new TypeError('fetch failed')
    }, onUnhandled)

    const chunks = await readAll(stream)

    expect(chunks).toHaveLength(1)
    expect(JSON.parse(chunks[0].replace(/^data: /, ''))).toEqual({
      type: 'error',
      payload: { message: 'AI_PROVIDER_UNAVAILABLE', code: 'AI_PROVIDER_UNAVAILABLE' },
    })
    expect(onUnhandled).toHaveBeenCalledTimes(1)
  })

  it('does not duplicate an error already sent before the run throws', async () => {
    const stream = createChatEventStream(async (send) => {
      send({ type: 'error', payload: { message: 'AI_RATE_LIMITED', code: 'AI_RATE_LIMITED' } })
      throw new TypeError('fetch failed')
    }, vi.fn())

    const chunks = await readAll(stream)

    expect(chunks).toHaveLength(1)
    expect(chunks[0]).toContain('AI_RATE_LIMITED')
  })

  it('ignores events after the consumer cancels without throwing', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let sendLate: (() => void) | null = null
    const stream = createChatEventStream(async (send) => {
      sendLate = () => send({ type: 'content_chunk', payload: { text: 'late' } })
      await gate
      sendLate()
      throw new TypeError('fetch failed')
    }, vi.fn())

    const reader = stream.getReader()
    await reader.cancel()
    release()

    await expect(Promise.resolve().then(() => sendLate?.())).resolves.toBeUndefined()
  })
})
