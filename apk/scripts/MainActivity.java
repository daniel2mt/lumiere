package app.lumiere.daniel;

import android.os.Bundle;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

/**
 * Lumière APK 1.0.1 — botão voltar do celular com callback próprio.
 *
 * O listener "backButton" do plugin @capacitor/app não entregava o
 * toque no aparelho (detalhe aberto, setinha do Android sem efeito,
 * relatado nos testes dev63–dev65), mesmo registrado na fonte e na
 * camada. Em vez de depender dessa entrega (hasListeners do plugin,
 * injeção JS, predictive back com target SDK 36), o próprio
 * MainActivity registra um OnBackPressedCallback — registrado depois
 * do super.onCreate(), ele fica no topo do dispatcher e recebe o
 * toque primeiro — e chama o JavaScript do app direto:
 * window.__lxNativeBackPress(), que a fonte (App.tsx) instala
 * chamando popView() no React, com a camada local como reserva.
 * Um toque fecha um nível só; a função devolve "exit" apenas na
 * raiz (nada aberto), e só então a activity termina. Qualquer falha
 * (JS ainda não carregado, exceção) também sai, como o voltar
 * padrão faria na raiz.
 *
 * Este arquivo é a fonte versionada; o projeto android/ é gerado no
 * CI (cap add) e não é versionado, então
 * scripts/apply-main-activity.sh copia este arquivo para dentro do
 * projeto gerado antes do build.
 */
public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                WebView webView = null;
                try {
                    if (getBridge() != null) webView = getBridge().getWebView();
                } catch (Exception ignored) {
                    // Sem WebView, cai para sair abaixo.
                }
                if (webView == null) {
                    finish();
                    return;
                }
                webView.evaluateJavascript(
                    "(function(){try{return window.__lxNativeBackPress"
                        + "?window.__lxNativeBackPress():'exit'}catch(e){return 'exit'}})()",
                    value -> {
                        if (value != null && value.contains("exit")) {
                            finish();
                        }
                    }
                );
            }
        });
    }
}
