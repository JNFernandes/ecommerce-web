import { Button } from '@/shared/ui/Button';
import { STARTERS } from '../lib/copy';

export interface StartersProps {
  readonly onPick: (text: string) => void;
}

/** Three example questions for an empty conversation; picking one sends it. */
export function Starters({ onPick }: StartersProps) {
  return (
    <ul className="flex flex-col items-start gap-2">
      {STARTERS.map((text) => (
        <li key={text}>
          <Button
            variant="outline"
            className="h-auto py-2 text-left"
            onClick={() => {
              onPick(text);
            }}
          >
            {text}
          </Button>
        </li>
      ))}
    </ul>
  );
}
