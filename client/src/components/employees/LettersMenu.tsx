import { useMutation } from '@tanstack/react-query';
import { ChevronDown, FileText } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { api, toMessage } from '@/lib/api';

const LETTERS = [
  { type: 'employment', label: 'Employment certificate', needsExit: false },
  { type: 'experience', label: 'Experience letter', needsExit: true },
  { type: 'relieving', label: 'Relieving letter', needsExit: true },
] as const;

/** Downloads a generated letter PDF for an employee (HR only). */
export function LettersMenu({ employeeId, hasExitDate }: { employeeId: string; hasExitDate: boolean }) {
  const [open, setOpen] = useState(false);
  const download = useMutation({
    mutationFn: async (type: string) => {
      const response = await api.get<Blob>(`/employees/${employeeId}/letters/${type}`, { responseType: 'blob' });
      const filename = /filename="([^"]+)"/.exec(String(response.headers['content-disposition'] ?? ''))?.[1] ?? `${type}-letter.pdf`;
      const href = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = href;
      link.download = filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    },
    onSuccess: () => setOpen(false),
    onError: (error) => toast.error(toMessage(error)),
  });

  return (
    <div className="relative">
      <Button variant="secondary" leftIcon={<FileText className="h-4 w-4" />} rightIcon={<ChevronDown className="h-4 w-4" />} onClick={() => setOpen((value) => !value)}>
        Letters
      </Button>
      {open ? (
        <div className="absolute right-0 z-20 mt-1 w-60 rounded-lg border border-slate-200 bg-white p-1 shadow-pop">
          {LETTERS.map((letter) => {
            const disabled = letter.needsExit && !hasExitDate;
            return (
              <button
                key={letter.type}
                type="button"
                disabled={disabled || download.isPending}
                title={disabled ? 'Start an exit to set the last working day first' : undefined}
                onClick={() => download.mutate(letter.type)}
                className="block w-full rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
              >
                {letter.label}
                {disabled ? <span className="block text-xs">Needs a last working day</span> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
