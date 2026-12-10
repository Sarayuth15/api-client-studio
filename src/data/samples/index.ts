import dummyjson from "@/data/samples/dummyjson.postman_collection.json";
import jsonplaceholder from "@/data/samples/jsonplaceholder.postman_collection.json";
import restCountries from "@/data/samples/rest-countries.postman_collection.json";
import type { CollectionBundle } from "@/lib/db/collections-repo";
import { importPostman } from "@/lib/import-export/postman";
import type { EnvVariable } from "@/lib/types";
import { createId } from "@/lib/utils";

export const SAMPLE_COLLECTIONS: readonly unknown[] = [jsonplaceholder, dummyjson, restCountries];

/** Build fresh sample collection bundles (new ids every call). */
export function buildSampleBundles(): CollectionBundle[] {
  return SAMPLE_COLLECTIONS.map((data) => importPostman(data).bundle);
}

export function buildSampleEnvironmentVariables(): EnvVariable[] {
  return [
    {
      id: createId(),
      key: "baseUrl",
      value: "https://jsonplaceholder.typicode.com",
      enabled: true,
      secret: false,
    },
    { id: createId(), key: "userId", value: "1", enabled: true, secret: false },
    { id: createId(), key: "token", value: "", enabled: true, secret: true },
  ];
}

export const SAMPLE_DISCLAIMER =
  "Sample collections use free public demo APIs (JSONPlaceholder, DummyJSON, REST Countries). They may be rate limited, change behavior or be unavailable, and their write operations are simulated - nothing is actually stored.";
