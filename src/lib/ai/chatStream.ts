import type { AgentEvent } from '@/lib/agent-loop'
import { classifyAiError } from '@/lib/ai/chatErrors'

export type ChatEventSender = (event: AgentEvent) => void

export function createChatEventStream(
  run: (send: ChatEventSender) => Promise<unknown>,
  onUnhandledError: (error: unknown) => void
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  let closed = false
  let errorSent = false

  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const send: ChatEventSender = (event) => {
        if (closed) return
        if (event.type === 'error') {
          if (errorSent) return
          errorSent = true
        }
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
        } catch {
          closed = true
        }
      }

      try {
        await run(send)
      } catch (error) {
        onUnhandledError(error)
        const code = classifyAiError(error)
        send({ type: 'error', payload: { message: code, code } })
      } finally {
        if (!closed) {
          closed = true
          try {
            controller.close()
          } catch {
            closed = true
          }
        }
      }
    },
    cancel() {
      closed = true
    },
  })
}
