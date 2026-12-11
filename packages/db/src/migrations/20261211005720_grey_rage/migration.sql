CREATE TABLE `orders` (
	`id` text PRIMARY KEY,
	`buyer_id` text NOT NULL,
	`seller_id` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`subtotal_cents` integer NOT NULL,
	`shipping_cents` integer DEFAULT 0 NOT NULL,
	`total_cents` integer NOT NULL,
	`currency` text DEFAULT 'usd' NOT NULL,
	`stripe_payment_intent_id` text UNIQUE,
	`carrier` text,
	`tracking_number` text,
	`ship_to` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`paid_at` integer,
	`shipped_at` integer,
	CONSTRAINT `fk_orders_buyer_id_user_id_fk` FOREIGN KEY (`buyer_id`) REFERENCES `user`(`id`),
	CONSTRAINT `fk_orders_seller_id_user_id_fk` FOREIGN KEY (`seller_id`) REFERENCES `user`(`id`)
);
--> statement-breakpoint
CREATE TABLE `order_item` (
	`id` text PRIMARY KEY,
	`order_id` text NOT NULL,
	`product_id` text,
	`variant_id` text,
	`title` text NOT NULL,
	`variant_label` text,
	`qty` integer NOT NULL,
	`unit_price_cents` integer NOT NULL,
	CONSTRAINT `fk_order_item_order_id_orders_id_fk` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_order_item_product_id_product_id_fk` FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON DELETE SET NULL,
	CONSTRAINT `fk_order_item_variant_id_product_variant_id_fk` FOREIGN KEY (`variant_id`) REFERENCES `product_variant`(`id`) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE TABLE `product` (
	`id` text PRIMARY KEY,
	`seller_id` text NOT NULL,
	`title` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`price_cents` integer NOT NULL,
	`currency` text DEFAULT 'usd' NOT NULL,
	`ships_from_city` text NOT NULL,
	`ships_from_country` text NOT NULL,
	`specs` text NOT NULL,
	`shipping_quote` text,
	`status` text DEFAULT 'active' NOT NULL,
	`rating_avg` real DEFAULT 0 NOT NULL,
	`sold_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_product_seller_id_user_id_fk` FOREIGN KEY (`seller_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `product_variant` (
	`id` text PRIMARY KEY,
	`product_id` text NOT NULL,
	`label` text NOT NULL,
	`price_cents` integer,
	`stock` integer DEFAULT 0 NOT NULL,
	CONSTRAINT `fk_product_variant_product_id_product_id_fk` FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `video` (
	`id` text PRIMARY KEY,
	`product_id` text NOT NULL,
	`seller_id` text NOT NULL,
	`stream_uid` text NOT NULL UNIQUE,
	`status` text DEFAULT 'uploading' NOT NULL,
	`hls_url` text,
	`thumbnail_url` text,
	`duration_sec` real,
	`caption` text DEFAULT '' NOT NULL,
	`segments` text NOT NULL,
	`like_count` integer DEFAULT 0 NOT NULL,
	`comment_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	CONSTRAINT `fk_video_product_id_product_id_fk` FOREIGN KEY (`product_id`) REFERENCES `product`(`id`) ON DELETE CASCADE,
	CONSTRAINT `fk_video_seller_id_user_id_fk` FOREIGN KEY (`seller_id`) REFERENCES `user`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
ALTER TABLE `user` ADD `account_type` text DEFAULT 'shopper' NOT NULL;--> statement-breakpoint
CREATE INDEX `order_seller_idx` ON `orders` (`seller_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `order_buyer_idx` ON `orders` (`buyer_id`);--> statement-breakpoint
CREATE INDEX `order_item_order_idx` ON `order_item` (`order_id`);--> statement-breakpoint
CREATE INDEX `product_seller_idx` ON `product` (`seller_id`);--> statement-breakpoint
CREATE INDEX `variant_product_idx` ON `product_variant` (`product_id`);--> statement-breakpoint
CREATE INDEX `video_product_idx` ON `video` (`product_id`);--> statement-breakpoint
CREATE INDEX `video_seller_idx` ON `video` (`seller_id`);--> statement-breakpoint
CREATE INDEX `video_feed_idx` ON `video` (`status`,`created_at`);