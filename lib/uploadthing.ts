import { createUploadthing, type FileRouter } from 'uploadthing/next';
import { UploadThingError } from 'uploadthing/server';
import { MAX_FILES, uploadError } from './validation';
import { clientIp, rateLimited, TEN_MINUTES } from './security';

const f = createUploadthing();

export const ourFileRouter = {
  orderFiles: f({
    image: { maxFileSize: '64MB', maxFileCount: MAX_FILES },
    blob: { maxFileSize: '64MB', maxFileCount: MAX_FILES },
  })
    .middleware(({ req, files }) => {
      // Uploads need no login, so cap how often one address can upload.
      if (rateLimited(`upload:ip:${clientIp(req)}`, 10, TEN_MINUTES)) {
        throw new UploadThingError('Too many uploads. Please wait a few minutes and try again.');
      }
      const error = uploadError(files);
      if (error) throw new UploadThingError(error);
      return {};
    })
    .onUploadComplete(({ file }) => {
      console.log('[uploadthing] upload complete:', file.name, file.ufsUrl);
      return { url: file.ufsUrl, name: file.name, size: file.size };
    }),
} satisfies FileRouter;

export type OurFileRouter = typeof ourFileRouter;
