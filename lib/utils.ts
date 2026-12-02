import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** After a failed submit, bring the first error message in a form into view. */
export function scrollToFirstError(formId: string) {
  // Wait for React to render the new error messages first.
  setTimeout(() => {
    const el = document.querySelector<HTMLElement>(`#${formId} [data-field-error]`);
    (el?.parentElement ?? el)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, 50);
}
