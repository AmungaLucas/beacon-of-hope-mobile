// Web build: browsers block inline popups inside iframes, so the giver uses
// Paystack's hosted checkout in a new tab and the app re-checks on return.
import { Body, Button } from './ui';
import type { CardEvent } from './card-checkout';

export function CardCheckout({
  checkoutUrl,
  onFinished,
  onEvent,
}: {
  accessCode: string;
  checkoutUrl: string | null;
  onFinished: () => void;
  onEvent: (event: CardEvent, message?: string) => void;
}) {
  if (!checkoutUrl) {
    return (
      <Body muted>
        The card checkout could not open just now. Check the payment status before starting
        another gift.
      </Body>
    );
  }
  return (
    <>
      <Body>Your card details are entered directly on Paystack’s secure checkout page.</Body>
      <Button
        icon="open-outline"
        onPress={() => {
          window.open(checkoutUrl, '_blank', 'noopener,noreferrer');
          onFinished();
        }}
      >
        Open secure card checkout
      </Button>
      <Button secondary onPress={onFinished}>
        I’ve finished · check my gift
      </Button>
    </>
  );
}
