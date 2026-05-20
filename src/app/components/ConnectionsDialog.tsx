import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { AppSettings } from '../types';

interface ConnectionsDialogProps {
  isOpen: boolean;
  settings: AppSettings | null;
  onClose: () => void;
}

export function ConnectionsDialog({
  isOpen,
  settings,
  onClose,
}: ConnectionsDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-xl bg-slate-900 text-white border-slate-700">
        <DialogHeader>
          <DialogTitle>Connections</DialogTitle>
          <DialogDescription className="text-slate-400">
            Configure these values in your root .env file, then restart the server.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border border-slate-700 bg-slate-950 p-4">
            <h3 className="text-sm font-medium text-white">Required Environment Variables</h3>
            <div className="mt-3 space-y-2 text-sm text-slate-300">
              <p>MONGODB_URI</p>
              <p>OPENAI_API_KEY</p>
              <p>OPENAI_MODEL</p>
              <p>DEVFORGE_USER_ID</p>
              <p>PORT</p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-700 bg-slate-950 p-4 text-sm text-slate-300 space-y-2">
            <p>MongoDB: {settings?.mongoConfigured ? 'configured' : 'not configured'}</p>
            <p>OpenAI: {settings?.openAiConfigured ? 'configured' : 'not configured'}</p>
            <p>Model: {settings?.openAiModel || 'gpt-4.1-nano'}</p>
            <p>User ID: {settings?.userId || 'generated at runtime'}</p>
          </div>

          <div className="rounded-lg border border-blue-800/40 bg-blue-950/20 p-4 text-xs text-blue-200 space-y-1">
            <p>Example:</p>
            <p>MONGODB_URI=mongodb+srv://...</p>
            <p>OPENAI_API_KEY=sk-...</p>
            <p>OPENAI_MODEL=gpt-4.1-nano</p>
            <p>DEVFORGE_USER_ID=69cdbcfcee177970592d1d06</p>
          </div>
          <Button
            onClick={onClose}
            className="w-full bg-blue-600 hover:bg-blue-700"
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}