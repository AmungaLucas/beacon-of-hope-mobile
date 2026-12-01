// Paystack inline checkout, resumed from the server-issued access_code inside
// a webview. The giver stays in the app; card details are entered on
// Paystack's own PCI-compliant page and never reach Beacon of Hope.
import { useRef } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import * as WebBrowser from 'expo-web-browser';
import { apiUrl } from '../lib/api';
import { Body, Button } from './ui';

export type CardEvent = 'success' | 'cancelled' | 'error';

function checkoutOrigin() {
  try {
    return new URL(apiUrl).origin;
  } catch {
    return 'https://beacon.jobready.co.ke';
  }
}

// inline.js resumes an open transaction by its access_code; no keys are
// embedded in the page. Results travel back over the webview message bridge.
function inlinePage(accessCode: string) {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script src="https://js.paystack.co/v1/inline.js"></script>
<style>html,body{margin:0;padding:0;background:transparent}</style></head>
<body><script>
function post(msg) {
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(msg));
}
window.onload = function () {
  try {
    PaystackPop.resumeTransaction({
      accessCode: ${JSON.stringify(accessCode)},
      onSuccess: function (t) { post({ event: 'success', reference: t && t.reference }); },
      onCancel: function () { post({ event: 'cancelled' }); },
    });
    post({ event: 'ready' });
  } catch (e) {
    post({ event: 'error', message: String((e && e.message) || e) });
  }
};
</script></body></html>`;
}

export function CardCheckout({
  accessCode,
  checkoutUrl,
  onFinished,
  onEvent,
}: {
  accessCode: string;
  checkoutUrl: string | null;
  onFinished: () => void;
  onEvent: (event: CardEvent, message?: string) => void;
}) {
  const settled = useRef(false);
  function handle(data: string) {
    let payload: { event?: string; message?: string } = {};
    try {
      payload = JSON.parse(data);
    } catch {
      return;
    }
    if (!payload.event || settled.current) return;
    if (payload.event === 'ready') return;
    if (payload.event === 'success') {
      settled.current = true;
      onEvent('success');
      onFinished();
      return;
    }
    if (payload.event === 'cancelled') {
      settled.current = true;
      onEvent('cancelled');
      return;
    }
    if (payload.event === 'error') onEvent('error', payload.message);
  }
  return (
    <View style={{ gap: 14 }}>
      <View style={{ height: 430 }}>
        <WebView
          originWhitelist={['*']}
          source={{ html: inlinePage(accessCode), baseUrl: checkoutOrigin() }}
          javaScriptEnabled
          domStorageEnabled
          thirdPartyCookiesEnabled
          sharedCookiesEnabled
          onMessage={(event) => handle(event.nativeEvent.data)}
          onError={() => onEvent('error', 'The secure checkout could not load.')}
        />
      </View>
      {checkoutUrl ? (
        <>
          <Body muted>
            Card box not loading? Open Paystack’s hosted secure page instead — you will be
            returned here.
          </Body>
          <Button
            secondary
            icon="open-outline"
            onPress={() => void WebBrowser.openBrowserAsync(checkoutUrl)}
          >
            Open secure page
          </Button>
        </>
      ) : null}
    </View>
  );
}
