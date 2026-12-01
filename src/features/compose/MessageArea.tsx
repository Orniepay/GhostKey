import './MessageArea.css'

export interface MessageAreaProps {
  /** The text of the core EditingState. Shown exactly as given. */
  readonly text: string
}

export const MESSAGE_HINT = 'Your message shows here'

export function MessageArea({ text }: MessageAreaProps) {
  return (
    <section className="message-area" aria-label="Message" data-testid="message-area">
      {text === '' ? (
        <p className="message-area__hint" data-testid="message-hint">
          {MESSAGE_HINT}
        </p>
      ) : (
        <p className="message-area__text" data-testid="message-text">
          {text}
        </p>
      )}
    </section>
  )
}
