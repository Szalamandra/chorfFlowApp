// Backup files in the browser preview: a download and a file field.

export async function sendFile(name: string, text: string): Promise<void> {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

export function pickFile(): Promise<string | null> {
  return new Promise((done, stop) => {
    const field = document.createElement('input');
    field.type = 'file';
    // It has to be on the page, or some browsers never report the chosen file.
    field.style.display = 'none';
    document.body.append(field);
    field.addEventListener('cancel', () => {
      field.remove();
      done(null);
    });
    field.addEventListener('change', () => {
      const file = field.files?.[0];
      field.remove();
      if (file) file.text().then(done, stop);
      else done(null);
    });
    field.click();
  });
}
