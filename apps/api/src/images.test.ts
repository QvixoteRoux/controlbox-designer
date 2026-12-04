import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { describe, expect, it } from "vitest";
import { S3ImageStore, type S3Sender } from "./images.js";

const KEY = "components/12-0b5c3c1e-8a4e-4c39-9f3c-2b1d6e7f8a90.png";

/** An in-memory S3: just the four commands S3ImageStore sends. */
function fakeS3(bucketExists = true) {
  const objects = new Map<string, { body: Buffer; contentType?: string }>();
  const created: string[] = [];
  const notFound = (name: string) =>
    Object.assign(new Error(name), { name, $metadata: { httpStatusCode: 404 } });

  const handle = (command: unknown) => {
    if (command instanceof HeadBucketCommand) {
      if (!bucketExists) throw notFound("NotFound");
      return {};
    }
    if (command instanceof CreateBucketCommand) {
      created.push(command.input.Bucket!);
      bucketExists = true;
      return {};
    }
    if (command instanceof PutObjectCommand) {
      const { Bucket, Key, Body, ContentType } = command.input;
      objects.set(`${Bucket}/${Key}`, { body: Body as Buffer, contentType: ContentType });
      return {};
    }
    if (command instanceof GetObjectCommand) {
      const object = objects.get(`${command.input.Bucket}/${command.input.Key}`);
      if (!object) throw notFound("NoSuchKey");
      return { Body: { transformToByteArray: () => Promise.resolve(new Uint8Array(object.body)) } };
    }
    throw new Error("unexpected command");
  };
  const client: S3Sender = {
    send: ((command: unknown) => Promise.resolve().then(() => handle(command))) as S3Sender["send"],
  };
  return { client, objects, created };
}

describe("S3ImageStore", () => {
  it("saves an image under its key with its content type and reads it back", async () => {
    const s3 = fakeS3();
    const store = new S3ImageStore(s3.client, "images");
    const data = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

    await store.save(KEY, data);

    expect(s3.objects.get(`images/${KEY}`)?.contentType).toBe("image/png");
    expect(await store.read(KEY)).toEqual(data);
  });

  it("returns null for a missing image", async () => {
    const store = new S3ImageStore(fakeS3().client, "images");
    expect(await store.read(KEY)).toBeNull();
  });

  it("refuses keys that aren't image keys", async () => {
    const store = new S3ImageStore(fakeS3().client, "images");
    await expect(store.read("../secrets.txt")).rejects.toThrow("Invalid image key");
    await expect(store.save("components/x.svg", Buffer.from("x"))).rejects.toThrow(
      "Invalid image key",
    );
  });

  it("creates the bucket only when it's missing", async () => {
    const missing = fakeS3(false);
    await new S3ImageStore(missing.client, "images").ensureBucket();
    expect(missing.created).toEqual(["images"]);

    const existing = fakeS3(true);
    await new S3ImageStore(existing.client, "images").ensureBucket();
    expect(existing.created).toEqual([]);
  });
});
