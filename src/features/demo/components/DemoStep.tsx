import { useId } from 'react';
import { Link } from 'react-router';
import { buttonBase, BUTTON_VARIANTS } from '@/shared/ui/buttonStyles';
import { LOOK_FOR, openLabel, type DemoStepCopy } from '../copy';
import { CopyPromptButton } from './CopyPromptButton';

export interface DemoStepProps {
  readonly step: DemoStepCopy;
}

/**
 * One step of the guide as a panel: numbered heading, what to do, what to look for, a link to
 * the screen, and for steps 6 and 7 each prompt with its own copy button.
 */
export function DemoStep({ step }: DemoStepProps) {
  const baseId = useId();
  return (
    <li className="flex flex-col items-start gap-3 rounded-panel border border-line bg-paper p-6">
      <h2 className="text-lg font-semibold text-ink">
        {step.order}. {step.title}
      </h2>
      <p className="text-base text-ink">{step.instruction}</p>
      <p className="text-base text-ink-soft">
        {LOOK_FOR} {step.lookFor}
      </p>
      <Link to={step.link.to} className={`${buttonBase} ${BUTTON_VARIANTS.primary}`}>
        {openLabel(step.link.label)}
      </Link>
      {step.prompts?.map((prompt, index) => {
        const id = `${baseId}-prompt-${String(index)}`;
        return (
          <div key={prompt} className="flex w-full flex-col items-start gap-2">
            <q id={id} className="text-base break-words text-ink">
              {prompt}
            </q>
            <CopyPromptButton text={prompt} describedBy={id} />
          </div>
        );
      })}
    </li>
  );
}
