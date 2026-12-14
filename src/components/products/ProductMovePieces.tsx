'use client';

import React, { useState } from 'react';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { MovePiecesDialog } from './MovePiecesDialog';

/**
 * «نقل قطع لمنتج تاني» — the card that opens the owner's hand move of FREE pieces from this product to another, colour by colour
 * (13/12). Drawn only for a person who holds BOTH `inventory.adjust` and `products.piece_correction` — the two keys the door
 * `POST /api/products/[id]/move-pieces` asks for; hiding it here is a courtesy, the door is what refuses. Nothing is read or
 * written until the dialog is opened; after a move the page is reloaded so every figure on it is the new one.
 */
export function ProductMovePieces({ productId }: { productId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <CardHeader title="نقل قطع لمنتج تاني" />
      <CardContent>
        <div className="space-y-3" data-testid="move-pieces-card">
          <p className="text-note leading-relaxed text-[var(--sys-muted-foreground)]">
            بتنقل قطع متاحة بس من هالمنتج لمنتج تاني بألوانها الحقيقية، بنقلة وحدة وبسبب. ما بينتقل المحجوز ولا المشحون ولا الراجع اللي لسا ما انستلم.
          </p>
          <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
            نقل قطع…
          </Button>
        </div>
      </CardContent>
      {open && <MovePiecesDialog productId={productId} onClose={() => setOpen(false)} onMoved={() => window.location.reload()} />}
    </Card>
  );
}
