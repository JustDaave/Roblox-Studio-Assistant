import Editor from '@monaco-editor/react';
import { Script } from '../types';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Download, Copy, Play, Save, Trash2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

interface ScriptEditorProps {
  script: Script;
  isDirty: boolean;
  isSaving: boolean;
  onUpdateName: (name: string) => void;
  onUpdateContent: (content: string) => void;
  onSave: () => void;
  onDelete: () => void;
}

export function ScriptEditor({
  script,
  isDirty,
  isSaving,
  onUpdateName,
  onUpdateContent,
  onSave,
  onDelete,
}: ScriptEditorProps) {
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(script.content);
      toast.success('Script copied to clipboard');
    } catch (error) {
      // Fallback for clipboard API
      const textArea = document.createElement('textarea');
      textArea.value = script.content;
      textArea.style.position = 'fixed';
      textArea.style.left = '-999999px';
      document.body.appendChild(textArea);
      textArea.select();
      try {
        document.execCommand('copy');
        toast.success('Script copied to clipboard');
      } catch (err) {
        toast.error('Failed to copy script');
      }
      document.body.removeChild(textArea);
    }
  };

  const handleDownload = () => {
    const blob = new Blob([script.content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = script.name;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Script downloaded');
  };

  const handleTest = () => {
    toast.info('Testing in Roblox Studio...');
  };

  return (
    <div className="h-full flex flex-col bg-slate-900">
      <div className="flex items-center justify-between p-3 border-b border-slate-700">
        <div className="min-w-0 flex-1 pr-4">
          <Input
            value={script.name}
            onChange={(event) => onUpdateName(event.target.value)}
            className="h-9 max-w-md bg-slate-800 border-slate-700 text-white"
            placeholder="Script name"
          />
          <p className="text-xs text-slate-400">Lua Script{isDirty ? ' • Unsaved changes' : ''}</p>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            onClick={onSave}
            disabled={!isDirty || isSaving}
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            {isSaving ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" />}
            Save
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleCopy}
            className="bg-slate-800 border-slate-700 text-white hover:bg-slate-700"
          >
            <Copy className="w-4 h-4 mr-1" />
            Copy
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleDownload}
            className="bg-slate-800 border-slate-700 text-white hover:bg-slate-700"
          >
            <Download className="w-4 h-4 mr-1" />
            Download
          </Button>
          <Button
            size="sm"
            onClick={handleTest}
            className="bg-green-600 hover:bg-green-700 text-white"
          >
            <Play className="w-4 h-4 mr-1" />
            Test in Studio
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={onDelete}
            className="border-red-900 bg-red-950 text-red-200 hover:bg-red-900/70 hover:text-white"
          >
            <Trash2 className="w-4 h-4 mr-1" />
            Delete
          </Button>
        </div>
      </div>

      <div className="flex-1">
        <Editor
          height="100%"
          language="lua"
          theme="vs-dark"
          value={script.content}
          onChange={(value) => onUpdateContent(value || '')}
          options={{
            minimap: { enabled: false },
            fontSize: 14,
            lineNumbers: 'on',
            scrollBeyondLastLine: false,
            wordWrap: 'on',
            automaticLayout: true,
          }}
        />
      </div>
    </div>
  );
}