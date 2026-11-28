import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export interface StorageDriver {
  put(key: string, body: Buffer, mimeType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  // Short-lived direct download URL, or null when the API must stream the file.
  signedUrl(key: string, fileName: string): Promise<string | null>;
}

// Development default: files on local disk, outside the web root.
function localDriver(root: string): StorageDriver {
  const resolve = (key: string) => {
    const target = path.resolve(root, key);

    if (!target.startsWith(path.resolve(root) + path.sep)) {
      throw new Error("Invalid storage key");
    }

    return target;
  };

  return {
    async put(key, body) {
      const target = resolve(key);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, body);
    },
    get: (key) => readFile(resolve(key)),
    delete: (key) => rm(resolve(key), { force: true }),
    signedUrl: async () => null,
  };
}

// Any S3-compatible object store (AWS S3, MinIO, R2).
function s3Driver(bucket: string): StorageDriver {
  const client = new S3Client({
    region: process.env.S3_REGION || "us-east-1",
    ...(process.env.S3_ENDPOINT && { endpoint: process.env.S3_ENDPOINT, forcePathStyle: true }),
  });

  return {
    async put(key, body, mimeType) {
      await client.send(
        new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: mimeType })
      );
    },
    async get(key) {
      const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      return Buffer.from(await result.Body!.transformToByteArray());
    },
    async delete(key) {
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    signedUrl: (key, fileName) =>
      getSignedUrl(
        client,
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
          ResponseContentDisposition: `inline; filename="${encodeURIComponent(fileName)}"`,
        }),
        { expiresIn: 60 }
      ),
  };
}

let driver: StorageDriver | undefined;

// Created on first use so environment variables are already loaded.
export function storage(): StorageDriver {
  driver ??=
    process.env.STORAGE_DRIVER === "s3"
      ? s3Driver(process.env.S3_BUCKET || "fieldops")
      : localDriver(process.env.UPLOAD_DIR || path.resolve(process.cwd(), "uploads"));

  return driver;
}
