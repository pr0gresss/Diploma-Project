ALTER TABLE "materials"
  DROP CONSTRAINT "materials_mime_type_check",
  ADD CONSTRAINT "materials_mime_type_check" CHECK ("mime_type" IN (
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/msword',
    'application/vnd.ms-powerpoint',
    'text/plain', 'text/markdown', 'text/csv'
  ));
