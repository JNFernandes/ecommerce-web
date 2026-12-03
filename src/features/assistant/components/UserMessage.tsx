import { YOU_SAID } from '../lib/copy';

export interface UserMessageProps {
  readonly text: string;
}

/** The customer's message: a right-aligned ink bubble, its text always plain text. */
export function UserMessage({ text }: UserMessageProps) {
  return (
    <li className="flex justify-end">
      <p className="max-w-4/5 rounded-panel bg-ink px-4 py-3 break-words whitespace-pre-wrap text-paper">
        <span className="sr-only">{YOU_SAID} </span>
        {text}
      </p>
    </li>
  );
}
