//! A server's public store against a wiremock Engine. Fake tokens and ids only.
use launcher_core::{
    invite::{InviteClient, InviteLink},
    store::{checkout_url_allowed, ReceiptStatus, ReportReason},
    ErrorCode,
};
use serde_json::{json, Value};
use wiremock::{
    matchers::{body_json, header, method, path},
    Mock, MockServer, ResponseTemplate,
};

const TOKEN: &str = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const STORE: &str = "/api/v1/invites/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/store";
const IMAGE: &str =
    "/api/v1/invites/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/store/images/abc123";

fn envelope(data: Value) -> Value {
    json!({ "success": true, "data": data, "error": null, "meta": { "requestId": "r" } })
}

fn link(server: &MockServer) -> InviteLink {
    InviteLink::parse(&format!("{}/{TOKEN}", server.uri())).unwrap()
}

fn invites() -> InviteClient {
    InviteClient::new(launcher_core::http::client("test").unwrap())
}

async fn mount_config(server: &MockServer) {
    Mock::given(method("GET"))
        .and(path("/config.json"))
        .respond_with(
            ResponseTemplate::new(200).set_body_json(json!({ "engineUrl": server.uri() })),
        )
        .mount(server)
        .await;
}

async fn mount(server: &MockServer, route: &str, template: ResponseTemplate) {
    Mock::given(method("GET"))
        .and(path(route))
        .respond_with(template)
        .mount(server)
        .await;
}

#[tokio::test]
async fn reads_public_store() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    let data = json!({
        "name": "Ember", "selling": true, "launcher": true, "team": "Ember Collective",
        "packages": [{
            "id": "p1", "name": "VIP", "description": "d", "category": "rank", "kind": "recurring",
            "currency": "usd", "priceMinor": 999, "interval": "month", "bedrock": false,
            "featured": true, "position": 1
        }],
        "page": { "version": 1 },
        "live": {
            "recent": [{ "playerName": "Steve", "packageName": "VIP", "at": "2026-11-01T00:00:00Z" }],
            "supporters": [{ "playerName": "Alex" }],
            "goals": { "s1": { "percent": 42 } }
        }
    });
    mount(
        &server,
        STORE,
        ResponseTemplate::new(200).set_body_json(envelope(data)),
    )
    .await;
    let store = invites()
        .public_store(&link(&server))
        .await
        .unwrap()
        .unwrap();
    assert!(store.launcher);
    assert!(store.selling);
    assert_eq!(store.packages[0].price_minor, 999);
    assert_eq!(store.packages[0].interval.as_deref(), Some("month"));
    assert_eq!(store.team, "Ember Collective");
    assert_eq!(store.live.recent[0].player_name, "Steve");
    assert_eq!(store.live.goals["s1"].percent, 42.0);
}

#[tokio::test]
async fn room_falls_back_when_store_404s() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    mount(
        &server,
        STORE,
        ResponseTemplate::new(404).set_body_string("not found"),
    )
    .await;
    assert!(invites()
        .public_store(&link(&server))
        .await
        .unwrap()
        .is_none());
}

#[tokio::test]
async fn store_503_stores_not_configured_is_none() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    let body = json!({ "success": false, "error": { "code": "stores_not_configured" } });
    mount(
        &server,
        STORE,
        ResponseTemplate::new(503).set_body_json(body),
    )
    .await;
    assert!(invites()
        .public_store(&link(&server))
        .await
        .unwrap()
        .is_none());
}

#[tokio::test]
async fn store_429_is_rate_limited() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    mount(&server, STORE, ResponseTemplate::new(429)).await;
    let err = invites().public_store(&link(&server)).await.unwrap_err();
    assert_eq!(err.code, ErrorCode::InviteRateLimited);
}

#[tokio::test]
async fn error_never_contains_token() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    for status in [429u16, 500] {
        server.reset().await;
        mount_config(&server).await;
        mount(&server, STORE, ResponseTemplate::new(status)).await;
        let err = invites().public_store(&link(&server)).await.unwrap_err();
        assert!(!format!("{err:?}").contains(TOKEN));
        assert!(!format!("{err}").contains(TOKEN));
    }
    server.reset().await;
    mount_config(&server).await;
    mount(
        &server,
        STORE,
        ResponseTemplate::new(200).set_body_string("{not json"),
    )
    .await;
    let err = invites().public_store(&link(&server)).await.unwrap_err();
    assert!(!format!("{err:?}").contains(TOKEN));
}

#[tokio::test]
async fn image_reads_png_and_rejects_non_image_bytes() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    mount(
        &server,
        IMAGE,
        ResponseTemplate::new(200).set_body_bytes(b"\x89PNG\r\n\x1a\n pixels".to_vec()),
    )
    .await;
    let bytes = invites()
        .store_image(&link(&server), "abc123")
        .await
        .unwrap();
    assert!(bytes.unwrap().starts_with(b"\x89PNG"));

    server.reset().await;
    mount_config(&server).await;
    mount(
        &server,
        IMAGE,
        ResponseTemplate::new(200).set_body_bytes(b"<html>nope".to_vec()),
    )
    .await;
    assert!(invites()
        .store_image(&link(&server), "abc123")
        .await
        .unwrap()
        .is_none());
    // An id that isn't a plain slug asks nobody.
    assert!(invites()
        .store_image(&link(&server), "../x")
        .await
        .unwrap()
        .is_none());
}

#[tokio::test]
async fn package_image_reads_the_package_route() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    mount(
        &server,
        "/api/v1/invites/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/store/packages/p-1/image",
        ResponseTemplate::new(200).set_body_bytes(b"\xFF\xD8\xFF\xE0jpeg".to_vec()),
    )
    .await;
    let bytes = invites()
        .package_image(&link(&server), "p-1")
        .await
        .unwrap();
    assert!(bytes.unwrap().starts_with(b"\xFF\xD8"));
    // A 404 (no picture) is no picture, and an id that isn't a slug asks nobody.
    assert!(invites()
        .package_image(&link(&server), "p-2")
        .await
        .unwrap()
        .is_none());
    assert!(invites()
        .package_image(&link(&server), "../x")
        .await
        .unwrap()
        .is_none());
}

#[tokio::test]
async fn older_engines_without_the_site_flag_still_parse() {
    let view: launcher_core::invite::InviteView =
        serde_json::from_value(json!({ "name": "s" })).unwrap();
    assert!(view.site.is_none());
    let view: launcher_core::invite::InviteView = serde_json::from_value(json!({
        "name": "s",
        "site": { "launcher": true, "preset": "nether", "accent": "#ff6600", "bannerImageId": "b1" }
    }))
    .unwrap();
    let site = view.site.unwrap();
    assert!(site.launcher);
    assert_eq!(site.preset, "nether");
    assert_eq!(site.banner_image_id, "b1");
}

#[test]
fn list_entries_carry_the_site_flag_when_sent() {
    let with: launcher_core::public_list::PublicServer = serde_json::from_value(json!({
        "token": "t", "site": { "launcher": true, "preset": "end" }
    }))
    .unwrap();
    assert!(with.site.unwrap().launcher);
    let without: launcher_core::public_list::PublicServer =
        serde_json::from_value(json!({ "token": "t" })).unwrap();
    assert!(without.site.is_none());
}

const CHECKOUT: &str = "/api/v1/invites/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/store/checkout";
const REPORT: &str = "/api/v1/invites/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/store/report";
const RECEIPT: &str =
    "/api/v1/invites/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/store/receipts/rcpt-secret";

async fn mount_post(server: &MockServer, route: &str, template: ResponseTemplate) {
    Mock::given(method("POST"))
        .and(path(route))
        .respond_with(template)
        .mount(server)
        .await;
}

#[tokio::test]
async fn checkout_sends_return_to_launcher_and_bearer() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    Mock::given(method("POST"))
        .and(path(CHECKOUT))
        .and(header("Authorization", "Bearer plt_x"))
        .and(body_json(
            json!({"packageId":"blaze","minecraftName":"Steve","returnTo":"launcher"}),
        ))
        .respond_with(ResponseTemplate::new(200).set_body_json(envelope(
            json!({"url":"https://checkout.stripe.com/c/pay/abc","receipt":"rcpt-secret"}),
        )))
        .expect(1)
        .mount(&server)
        .await;
    let checkout = invites()
        .store_checkout(&link(&server), "blaze", "Steve", Some("plt_x"))
        .await
        .unwrap();
    assert_eq!(checkout.url.host_str(), Some("checkout.stripe.com"));
    assert_eq!(checkout.receipt.expose(), "rcpt-secret");
}

#[tokio::test]
async fn refuses_non_stripe_checkout_url() {
    for url in [
        "https://evil.example/pay",
        "http://checkout.stripe.com/c/pay/abc",
        "https://checkout.stripe.com:8443/c",
        "https://u:p@checkout.stripe.com/c",
        "https://checkout.stripe.com.evil.example/c",
    ] {
        let server = MockServer::start().await;
        mount_config(&server).await;
        mount_post(
            &server,
            CHECKOUT,
            ResponseTemplate::new(200).set_body_json(envelope(json!({"url": url, "receipt": "r"}))),
        )
        .await;
        let err = invites()
            .store_checkout(&link(&server), "blaze", "Steve", None)
            .await
            .unwrap_err();
        assert_eq!(err.code, ErrorCode::StoreCheckoutUrlRefused, "{url}");
    }
    assert!(checkout_url_allowed(
        &"https://checkout.stripe.com/c/pay/x".parse().unwrap()
    ));
}

#[tokio::test]
async fn maps_409_codes() {
    for (code, want) in [
        (
            "store_package_unavailable",
            ErrorCode::StorePackageUnavailable,
        ),
        (
            "store_already_subscribed",
            ErrorCode::StoreAlreadySubscribed,
        ),
        ("store_account_restricted", ErrorCode::StoreNotSelling),
        ("store_not_connected", ErrorCode::StoreNotSelling),
    ] {
        let server = MockServer::start().await;
        mount_config(&server).await;
        mount_post(
            &server,
            CHECKOUT,
            ResponseTemplate::new(409).set_body_json(json!({"success":false,"data":{"code":code}})),
        )
        .await;
        let err = invites()
            .store_checkout(&link(&server), "blaze", "Steve", None)
            .await
            .unwrap_err();
        assert_eq!(err.code, want, "{code}");
    }
}

#[tokio::test]
async fn maps_minecraft_name_not_found() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    mount_post(
        &server,
        CHECKOUT,
        ResponseTemplate::new(400)
            .set_body_json(json!({"success":false,"data":{"code":"minecraft_name_not_found"}})),
    )
    .await;
    let err = invites()
        .store_checkout(&link(&server), "blaze", "Nobody", None)
        .await
        .unwrap_err();
    assert_eq!(err.code, ErrorCode::MinecraftNameNotFound);
}

#[tokio::test]
async fn receipt_paid_with_deliveries() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    mount(
        &server,
        RECEIPT,
        ResponseTemplate::new(200).set_body_json(envelope(json!({
            "packageName":"Blaze","playerName":"Steve","status":"paid",
            "deliveries":{"pending":0,"done":3,"failed":0}
        }))),
    )
    .await;
    let r = invites()
        .store_receipt(&link(&server), "rcpt-secret")
        .await
        .unwrap();
    assert_eq!(r.status, ReceiptStatus::Paid);
    assert_eq!(r.deliveries.done, 3);
    assert_eq!(r.package_name, "Blaze");
}

#[tokio::test]
async fn receipt_unknown_status_is_unknown() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    mount(
        &server,
        RECEIPT,
        ResponseTemplate::new(200).set_body_json(envelope(json!({
            "packageName":"Blaze","playerName":"Steve","status":"mystery"
        }))),
    )
    .await;
    let r = invites()
        .store_receipt(&link(&server), "rcpt-secret")
        .await
        .unwrap();
    assert_eq!(r.status, ReceiptStatus::Unknown);
    assert_eq!(r.deliveries.pending, 0);
}

#[tokio::test]
async fn report_posts_reason_and_source() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    Mock::given(method("POST"))
        .and(path(REPORT))
        .and(body_json(
            json!({"reason":"scam","note":"took my money","source":"launcher"}),
        ))
        .respond_with(ResponseTemplate::new(200).set_body_json(envelope(json!({"ok":true}))))
        .expect(1)
        .mount(&server)
        .await;
    invites()
        .store_report(&link(&server), ReportReason::Scam, "took my money")
        .await
        .unwrap();
}

#[tokio::test]
async fn receipt_token_not_in_debug() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    mount_post(
        &server,
        CHECKOUT,
        ResponseTemplate::new(200).set_body_json(envelope(
            json!({"url":"https://checkout.stripe.com/c/pay/abc","receipt":"rcpt-secret"}),
        )),
    )
    .await;
    let checkout = invites()
        .store_checkout(&link(&server), "blaze", "Steve", None)
        .await
        .unwrap();
    assert!(!format!("{checkout:?}").contains("rcpt-secret"));
}

#[tokio::test]
async fn maps_invalid_minecraft_name() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    mount_post(
        &server,
        CHECKOUT,
        ResponseTemplate::new(400)
            .set_body_json(json!({"success":false,"data":{"code":"invalid_minecraft_name"}})),
    )
    .await;
    let err = invites()
        .store_checkout(&link(&server), "blaze", "stop", None)
        .await
        .unwrap_err();
    assert_eq!(err.code, ErrorCode::InvalidMinecraftName);
}

#[tokio::test]
async fn checkout_401_is_signed_out() {
    let server = MockServer::start().await;
    mount_config(&server).await;
    mount_post(&server, CHECKOUT, ResponseTemplate::new(401)).await;
    let err = invites()
        .store_checkout(&link(&server), "blaze", "Steve", Some("plt_expired"))
        .await
        .unwrap_err();
    assert_eq!(err.code, ErrorCode::PerlandSignedOut);
}
