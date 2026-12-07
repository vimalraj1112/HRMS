import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, ImagePlus, Save, Trash2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/Card';
import { CompanyLogo } from '@/components/ui/CompanyLogo';
import { Input, Textarea } from '@/components/ui/Input';
import { PageHeader } from '@/components/ui/PageHeader';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { toMessage } from '@/lib/api';
import { getMyCompany, removeMyLogo, replaceMyLogo, updateMyCompany } from '@/services/company.service';
import { useAuthStore } from '@/stores/auth.store';
import type { CompanyProfile } from '@/types/company';

const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

const profileSchema = z.object({
  name: z.string().trim().min(2, 'Company name is too short').max(160),
  email: z.string().trim().min(1, 'Company email is required').email('Enter a valid email address'),
  phone: z
    .string()
    .trim()
    .refine((value) => value === '' || /^[+]?[0-9\s()-]{7,20}$/.test(value), 'Enter a valid phone number'),
  address: z.string().trim().max(500),
  employeeCodePrefix: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{1,6}$/, 'Use 1 to 6 letters'),
});

type ProfileForm = z.infer<typeof profileSchema>;

const toForm = (company: CompanyProfile): ProfileForm => ({
  name: company.name,
  email: company.email,
  phone: company.phone ?? '',
  address: company.address ?? '',
  employeeCodePrefix: company.employeeCodePrefix,
});

export function CompanyProfilePage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const fileRef = useRef<HTMLInputElement>(null);

  const company = useQuery({ queryKey: ['company', 'me'], queryFn: getMyCompany });
  const form = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: '', email: '', phone: '', address: '', employeeCodePrefix: '' },
  });
  const { reset } = form;

  useEffect(() => {
    if (company.data) reset(toForm(company.data));
  }, [company.data, reset]);

  /** The header shows the company name and logo, so the stored user is refreshed too. */
  const applySaved = (saved: CompanyProfile) => {
    queryClient.setQueryData(['company', 'me'], saved);
    if (user?.company) setUser({ ...user, company: { ...user.company, name: saved.name, logoUrl: saved.logoUrl } });
    void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
  };

  const save = useMutation({
    mutationFn: (values: ProfileForm) => updateMyCompany(values),
    onSuccess: (saved) => {
      applySaved(saved);
      reset(toForm(saved));
      toast.success('Company profile saved');
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const uploadLogo = useMutation({
    mutationFn: replaceMyLogo,
    onSuccess: (saved) => {
      applySaved(saved);
      toast.success('Logo updated');
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const deleteLogo = useMutation({
    mutationFn: removeMyLogo,
    onSuccess: (saved) => {
      applySaved(saved);
      toast.success('Logo removed');
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const pickLogo = (file: File | undefined) => {
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) {
      toast.error('The logo must be a PNG, JPEG or WebP image.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast.error('The logo must be 2 MB or smaller.');
      return;
    }
    uploadLogo.mutate(file);
  };

  const header = <PageHeader title="Company profile" description="Your organisation's name, contact details and logo." />;

  if (company.isPending) {
    return (
      <>
        {header}
        <CardSkeleton className="min-h-64" />
      </>
    );
  }
  if (company.error || !company.data) {
    return (
      <>
        {header}
        <Card>
          <ErrorState message={toMessage(company.error)} onRetry={() => void company.refetch()} />
        </Card>
      </>
    );
  }

  const { errors, isDirty } = form.formState;
  const logoBusy = uploadLogo.isPending || deleteLogo.isPending;

  return (
    <>
      {header}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader title="Details" description="Shown to everyone in your company." />
          <form onSubmit={form.handleSubmit((values) => save.mutate(values))} noValidate>
            <CardContent className="grid gap-5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Input label="Company name" error={errors.name?.message} {...form.register('name')} />
              </div>
              <Input label="Company email" type="email" error={errors.email?.message} {...form.register('email')} />
              <Input label="Phone" type="tel" error={errors.phone?.message} {...form.register('phone')} />
              <div className="sm:col-span-2">
                <Textarea label="Address" rows={3} error={errors.address?.message} {...form.register('address')} />
              </div>
              <Input
                label="Employee code prefix"
                maxLength={6}
                className="uppercase"
                hint="New employees are numbered with this, e.g. ACME0042. Existing codes do not change."
                error={errors.employeeCodePrefix?.message}
                {...form.register('employeeCodePrefix')}
              />
            </CardContent>
            <CardFooter className="justify-end gap-2">
              <Button type="button" variant="secondary" disabled={!isDirty || save.isPending} onClick={() => reset(toForm(company.data))}>
                Discard
              </Button>
              <Button type="submit" leftIcon={<Save className="h-4 w-4" />} disabled={!isDirty} isLoading={save.isPending}>
                Save changes
              </Button>
            </CardFooter>
          </form>
        </Card>

        <Card className="h-fit">
          <CardHeader title="Logo" description="Shown in the header and on payslips." />
          <CardContent className="space-y-4">
            <div className="flex h-36 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
              <CompanyLogo
                src={company.data.logoUrl}
                className="max-h-full max-w-full"
                alt={`${company.data.name} logo`}
                fallback={
                  <div className="text-center text-slate-400">
                    <Building2 className="mx-auto h-8 w-8" aria-hidden />
                    <p className="mt-1 text-xs">No logo yet</p>
                  </div>
                }
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" leftIcon={<ImagePlus className="h-4 w-4" />} isLoading={uploadLogo.isPending} disabled={logoBusy} onClick={() => fileRef.current?.click()}>
                {company.data.logoUrl ? 'Replace logo' : 'Upload logo'}
              </Button>
              {company.data.logoUrl ? (
                <Button variant="ghost" size="sm" className="text-rose-700" leftIcon={<Trash2 className="h-4 w-4" />} isLoading={deleteLogo.isPending} disabled={logoBusy} onClick={() => deleteLogo.mutate()}>
                  Remove
                </Button>
              ) : null}
            </div>
            <p className="text-xs text-slate-500">PNG, JPEG or WebP, up to 2 MB. A square image looks best.</p>
            <input
              ref={fileRef}
              type="file"
              accept={LOGO_TYPES.join(',')}
              className="sr-only"
              tabIndex={-1}
              aria-label="Company logo file"
              onChange={(event) => {
                pickLogo(event.target.files?.[0]);
                event.target.value = '';
              }}
            />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
