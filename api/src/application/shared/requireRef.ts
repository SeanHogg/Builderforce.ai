/** Validate the bounded reference while retaining the owning service's error type. */
export function referenceValidator(Issue: new (message: string) => Error) {
  return (value: string, field: string): string => {
    const ref = value.trim();
    if (!ref || ref.length > 64) throw new Issue(`${field} is required and must be 64 characters or fewer`);
    return ref;
  };
}
