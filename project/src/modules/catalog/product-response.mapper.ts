import type { Box } from './entities/box.entity.js';
import type { BoxItem } from './entities/box-item.entity.js';
import type { Product } from './entities/product.entity.js';
import type { ProductImage } from './entities/product-image.entity.js';

/** Swagger `Id` in JSON: decimal string or null, never "null" / "undefined". */
export function asCatalogId(value: number | null | undefined): string | null {
  return value == null ? null : String(value);
}

type SeasonStatus = 'upcoming' | 'active' | 'ended';

type PublicVoiceSlice = {
  uuid: string;
  audio_url: string;
  public_url: string;
  title: string | null;
  grandma: { id: number; name: string };
};

function mapGrandmaRef(grandma: { id: number; name: string }) {
  return { id: String(grandma.id), name: grandma.name };
}

function mapSeasonBlock(
  season: NonNullable<Product['season']>,
  status: SeasonStatus,
) {
  return {
    id: String(season.id),
    name: season.name,
    start_date: season.start_date,
    end_date: season.end_date,
    created_at: season.created_at,
    updated_at: season.updated_at,
    status,
  };
}

function mapImages(images: ProductImage[]) {
  return images.map(({ id, image_url }) => ({ id: String(id), image_url }));
}

function mapBoxItems(items: BoxItem[]) {
  return items.map(({ id, product_id, item_name, quantity }) => ({
    id: String(id),
    product_id: asCatalogId(product_id),
    item_name,
    quantity: Number(quantity),
  }));
}

function productAvailability(product: Product): 'available' | 'made_to_order' | 'unavailable' {
  if (product.fulfillment_type === 'made_to_order') {
    return 'made_to_order';
  }
  return Number(product.stock) > 0 ? 'available' : 'unavailable';
}

function sharedProductScalars(product: Product) {
  return {
    id: String(product.id),
    name: product.name,
    description: product.description,
    sale_unit: product.sale_unit,
    storage_method: product.storage_method,
    status: product.status,
    fulfillment_type: product.fulfillment_type,
    lead_time_days: product.lead_time_days,
    allow_scheduling: product.allow_scheduling,
    created_at: product.created_at,
    updated_at: product.updated_at,
    price: Number(product.price),
    stock: product.stock == null ? null : Number(product.stock),
    grandma: mapGrandmaRef(product.grandma),
    channels: {
      regular: product.channel_regular,
      shipping: product.channel_shipping,
      event: product.channel_event,
    },
    availability: productAvailability(product),
    is_box: false as boolean,
  };
}

export function mapAdminProductResponse(input: {
  product: Product;
  images: ProductImage[];
  box: Box | null;
  boxItems: BoxItem[];
  seasonStatus: SeasonStatus | null;
}) {
  const { product, images, box, boxItems, seasonStatus } = input;
  const season = product.season;
  return {
    ...sharedProductScalars(product),
    category: {
      id: String(product.category.id),
      name: product.category.name,
      status: product.category.status,
      allows_shipping: product.category.allows_shipping,
    },
    season:
      season && seasonStatus
        ? mapSeasonBlock(season, seasonStatus)
        : null,
    images: mapImages(images),
    is_box: Boolean(box),
    box: box
      ? {
          voice_message_id: asCatalogId(box.voice_message_id),
          items: mapBoxItems(boxItems),
        }
      : null,
  };
}

export function mapPublicProductResponse(input: {
  product: Product;
  images: ProductImage[];
  box: Box | null;
  boxItems: BoxItem[];
  seasonStatus: SeasonStatus | null;
  ratingAvg: number | null;
  voice: PublicVoiceSlice | null;
}) {
  const { product, images, box, boxItems, seasonStatus, ratingAvg, voice } = input;
  const season = product.season;
  return {
    ...sharedProductScalars(product),
    rating_avg: ratingAvg,
    category: {
      id: String(product.category.id),
      name: product.category.name,
      status: product.category.status,
      created_at: product.category.created_at,
      updated_at: product.category.updated_at,
    },
    season:
      season && seasonStatus
        ? mapSeasonBlock(season, seasonStatus)
        : null,
    images: mapImages(images),
    is_box: Boolean(box),
    box: box
      ? {
          voice_message_id: asCatalogId(box.voice_message_id),
          voice_message: voice
            ? {
                uuid: voice.uuid,
                audio_url: voice.audio_url,
                public_url: voice.public_url,
                title: voice.title,
                grandma: mapGrandmaRef(voice.grandma),
              }
            : null,
          items: mapBoxItems(boxItems),
        }
      : null,
  };
}