import { ProductCard } from "./ProductCard";
import type { CategoryConfig, ProductCategory, ReviewProduct } from "../types/product";

type ProductGridProps = {
  products: ReviewProduct[];
  categories: CategoryConfig[];
  onFinalCategoryChange: (
    productId: string,
    finalCategory: ProductCategory | null,
  ) => void;
  onToggleOverride: (productId: string, show: boolean) => void;
  onClassify: (productId: string) => void;
  onGenerateContent: (productId: string) => void;
  onStartManualContent: (productId: string) => void;
  onPublishTelegram: (productId: string) => void;
  onSocialCaptionChange: (productId: string, caption: string) => void;
  onToggleContentEdit: (productId: string, editing: boolean) => void;
  onApprove: (productId: string) => void;
  onReject: (productId: string) => void;
  onUndo: (productId: string) => void;
};

export function ProductGrid({
  products,
  categories,
  onFinalCategoryChange,
  onToggleOverride,
  onClassify,
  onGenerateContent,
  onStartManualContent,
  onPublishTelegram,
  onSocialCaptionChange,
  onToggleContentEdit,
  onApprove,
  onReject,
  onUndo,
}: ProductGridProps) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {products.map((product) => (
        <ProductCard
          key={product.id}
          product={product}
          categories={categories}
          onFinalCategoryChange={onFinalCategoryChange}
          onToggleOverride={onToggleOverride}
          onClassify={onClassify}
          onGenerateContent={onGenerateContent}
          onStartManualContent={onStartManualContent}
          onPublishTelegram={onPublishTelegram}
          onSocialCaptionChange={onSocialCaptionChange}
          onToggleContentEdit={onToggleContentEdit}
          onApprove={onApprove}
          onReject={onReject}
          onUndo={onUndo}
        />
      ))}
    </div>
  );
}
