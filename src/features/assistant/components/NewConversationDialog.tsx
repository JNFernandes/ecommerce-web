import { Button } from '@/shared/ui/Button';
import { Dialog } from '@/shared/ui/Dialog';
import { DIALOG_BODY, DIALOG_CANCEL, DIALOG_CONFIRM, DIALOG_TITLE } from '../lib/copy';

export interface NewConversationDialogProps {
  readonly open: boolean;
  readonly onConfirm: () => void;
  /** Keeps the conversation (also Escape and the close button). */
  readonly onCancel: () => void;
}

/**
 * Asked before "New conversation" stops the answer being written. The `Dialog` primitive traps
 * focus and returns it to "New conversation" when it closes.
 */
export function NewConversationDialog({ open, onConfirm, onCancel }: NewConversationDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title={DIALOG_TITLE}
      description={DIALOG_BODY}
      footer={
        <>
          <Button variant="neutral" onClick={onCancel}>
            {DIALOG_CANCEL}
          </Button>
          <Button variant="danger" onClick={onConfirm}>
            {DIALOG_CONFIRM}
          </Button>
        </>
      }
    />
  );
}
