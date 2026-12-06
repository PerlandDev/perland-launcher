//! A server's modpack edited from the launcher: the Engine's Mod Studio, change, deploy and
//! invite routes (`/api/v1/stacks/{stack}/…`) against a wiremock Engine. Fake tokens only.
use launcher_core::{
    invite::Url,
    perland::{Apply, PackOp, SessionJwt, StackClient},
    ErrorCode,
};
use serde_json::{json, Value};
use wiremock::{
    matchers::{body_json, header, method, path, query_param},
    Mock, MockServer, ResponseTemplate,
};

const JWT: &str = "eyJ.a.b";
const BEARER: &str = "Bearer eyJ.a.b";
const BASE: &str = "0123456789abcdef0123456789abcdef01234567";

fn envelope(data: Value) -> Value {
    json!({ "success": true, "data": data, "error": null, "meta": { "requestId": "r" } })
}

fn refusal(code: &str) -> Value {
    json!({ "success": false, "data": { "code": code }, "error": "no", "meta": { "requestId": "r" } })
}

fn client(server: &MockServer) -> StackClient {
    let http = launcher_core::http::client_without_redirects("test").unwrap();
    StackClient::new(http, Url::parse(&server.uri()).unwrap())
}

fn jwt() -> SessionJwt {
    SessionJwt::new(JWT)
}

#[tokio::test]
async fn pack_mods_reads_the_list_and_its_commit() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/api/v1/stacks/survival/mods"))
        .and(header("x-user-token", BEARER))
        .respond_with(ResponseTemplate::new(200).set_body_json(envelope(json!({
            "pack": { "name": "Survival" },
            "commit": BASE,
            "curseForge": false,
            "enriched": true,
            "mods": [{
                "file": "mods/create.pw.toml", "name": "Create", "filename": "create-6.0.4.jar",
                "folder": "mods", "side": "both", "origin": "modrinth", "pinned": false,
                "projectId": "LNytGWDc", "versionId": "v1", "versionNumber": "6.0.4",
                "iconUrl": "https://cdn.example.com/i.png", "deployed": true
            }, { "file": "mods/own.jar", "name": "own", "filename": "own.jar", "side": "both",
                 "origin": "uploaded", "pinned": false, "deployed": true }]
        }))))
        .expect(1)
        .mount(&server)
        .await;
    let mods = client(&server).pack_mods(&jwt(), "survival").await.unwrap();
    assert_eq!(mods.commit, BASE);
    assert_eq!(mods.mods.len(), 2);
    assert_eq!(mods.mods[0].file, "mods/create.pw.toml");
    assert_eq!(mods.mods[0].project_id.as_deref(), Some("LNytGWDc"));
    assert_eq!(mods.mods[0].version_number.as_deref(), Some("6.0.4"));
    assert_eq!(mods.mods[1].origin, "uploaded");
    assert_eq!(mods.mods[1].project_id, None);
}

#[tokio::test]
async fn pack_draft_reads_items_and_teammates() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/api/v1/stacks/survival/mods/draft"))
        .respond_with(ResponseTemplate::new(200).set_body_json(envelope(json!({
            "draft": { "id": "c1", "head": "h1", "baseBranch": "main", "baseHead": "b1",
                       "saved": true, "pullRequest": null, "baseMoved": true, "stale": false,
                       "updatedAt": "2026-12-06T10:00:00Z", "serverRemovals": [], "foldsConfig": false },
            "items": [{ "op": "add", "file": "mods/create.pw.toml", "projectId": "P", "name": "Create",
                        "versionId": "v", "versionNumber": "6.0.4", "requested": true,
                        "paths": ["mods/create.pw.toml"] },
                      { "op": "add", "file": "mods/flywheel.pw.toml", "name": "Flywheel",
                        "requested": false, "requiredBy": ["Create"], "paths": ["mods/flywheel.pw.toml"] }],
            "files": [], "warnings": [{ "code": "needed_by", "file": "mods/x.pw.toml" }],
            "enriched": true,
            "others": [{ "id": "c2", "author": { "id": "u", "username": "ana" },
                         "updatedAt": "2026-12-06T10:00:00Z", "itemCount": 3, "fileCount": 0,
                         "pullRequest": null, "review": null }]
        }))))
        .mount(&server)
        .await;
    let draft = client(&server)
        .pack_draft(&jwt(), "survival")
        .await
        .unwrap();
    let head = draft.draft.unwrap();
    assert_eq!((head.id.as_str(), head.head.as_str()), ("c1", "h1"));
    assert!(head.saved && head.base_moved && !head.stale);
    assert_eq!(draft.items.len(), 2);
    assert!(draft.items[0].requested);
    assert_eq!(draft.items[1].required_by, vec!["Create".to_string()]);
    assert_eq!(
        draft.items[1].paths,
        vec!["mods/flywheel.pw.toml".to_string()]
    );
    assert_eq!(draft.warnings[0].code, "needed_by");
    assert_eq!(draft.others[0].author, "ana");
    assert_eq!(draft.others[0].item_count, 3);
}

#[tokio::test]
async fn pack_draft_without_one() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/api/v1/stacks/survival/mods/draft"))
        .respond_with(ResponseTemplate::new(200).set_body_json(envelope(json!({
            "draft": null, "items": [], "files": [], "warnings": [], "enriched": true, "others": []
        }))))
        .mount(&server)
        .await;
    let draft = client(&server)
        .pack_draft(&jwt(), "survival")
        .await
        .unwrap();
    assert!(draft.draft.is_none());
    assert!(draft.items.is_empty());
}

#[tokio::test]
async fn pack_stage_sends_operations_onto_the_draft() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/api/v1/stacks/survival/mods/apply"))
        .and(header("x-user-token", BEARER))
        .and(body_json(json!({
            "base": BASE,
            "operations": [
                { "op": "add", "source": "modrinth", "projectId": "P", "versionId": "V" },
                { "op": "add", "source": "modrinth", "projectId": "Q" },
                { "op": "remove", "file": "mods/x.pw.toml" }
            ],
            "publish": false
        })))
        .respond_with(ResponseTemplate::new(200).set_body_json(envelope(json!({
            "result": "saved", "change": { "id": "c1" }, "head": "h2",
            "steps": [
                { "op": "add", "file": "mods/create.pw.toml", "name": "Create", "requested": true },
                { "op": "add", "file": "mods/flywheel.pw.toml", "name": "Flywheel", "requested": false,
                  "requiredBy": ["Create"] }
            ]
        }))))
        .expect(1)
        .mount(&server)
        .await;
    let ops = [
        PackOp::Add {
            project_id: "P".into(),
            version_id: Some("V".into()),
        },
        PackOp::Add {
            project_id: "Q".into(),
            version_id: None,
        },
        PackOp::Remove {
            file: "mods/x.pw.toml".into(),
        },
    ];
    let saved = client(&server)
        .pack_stage(&jwt(), "survival", BASE, &ops)
        .await
        .unwrap();
    assert_eq!(saved.result, "saved");
    assert_eq!(saved.head.as_deref(), Some("h2"));
    // The draft view says no more than "added"; only this answer says what needed a dependency.
    assert_eq!(saved.steps.len(), 2);
    assert!(saved.steps[0].requested);
    assert_eq!(saved.steps[1].file, "mods/flywheel.pw.toml");
    assert!(!saved.steps[1].requested);
    assert_eq!(saved.steps[1].required_by, vec!["Create".to_string()]);
}

#[tokio::test]
async fn a_moved_pack_is_pack_draft_changed() {
    for code in [
        "pack_changed",
        "change_moved",
        "change_closed",
        "base_branch_changed",
    ] {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/api/v1/stacks/survival/mods/apply"))
            .respond_with(ResponseTemplate::new(409).set_body_json(refusal(code)))
            .mount(&server)
            .await;
        let error = client(&server)
            .pack_stage(
                &jwt(),
                "survival",
                BASE,
                &[PackOp::Remove {
                    file: "mods/x.pw.toml".into(),
                }],
            )
            .await
            .unwrap_err();
        assert_eq!(error.code, ErrorCode::PackDraftChanged, "{code}");
    }
}

#[tokio::test]
async fn refused_mods_and_reviews_have_their_codes() {
    for (status, code, want) in [
        (404, "mod_not_found", ErrorCode::PackModRefused),
        (400, "mod_incompatible", ErrorCode::PackModRefused),
        (400, "distribution_disabled", ErrorCode::PackModRefused),
        (409, "review_required", ErrorCode::PackDraftReview),
        (409, "publish_blocked", ErrorCode::PackHeld),
        (409, "pack_conflict", ErrorCode::PackHeld),
        (409, "change_conflict", ErrorCode::PackHeld),
        (409, "github_rules_refused", ErrorCode::PackHeld),
        (409, "github_reauth_required", ErrorCode::PackHeld),
        (502, "github_unavailable", ErrorCode::PackHeld),
        (409, "deploy_in_progress", ErrorCode::PackBusy),
    ] {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/api/v1/stacks/survival/mods/apply"))
            .respond_with(ResponseTemplate::new(status).set_body_json(refusal(code)))
            .mount(&server)
            .await;
        let error = client(&server)
            .pack_stage(
                &jwt(),
                "survival",
                BASE,
                &[PackOp::Add {
                    project_id: "P".into(),
                    version_id: None,
                }],
            )
            .await
            .unwrap_err();
        assert_eq!(error.code, want, "{code}");
    }
}

#[tokio::test]
async fn no_modpack_is_server_not_found() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/api/v1/stacks/survival/mods"))
        .respond_with(ResponseTemplate::new(404).set_body_json(json!({
            "success": false, "data": null, "error": "not found", "meta": { "requestId": "r" }
        })))
        .mount(&server)
        .await;
    let error = client(&server)
        .pack_mods(&jwt(), "survival")
        .await
        .unwrap_err();
    assert_eq!(error.code, ErrorCode::ServerNotFound);
}

#[tokio::test]
async fn revert_publish_and_restack_name_the_change() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/api/v1/stacks/survival/changes/c1/revert"))
        .and(body_json(
            json!({ "paths": ["mods/a.pw.toml"], "expectedHead": "h1" }),
        ))
        .respond_with(ResponseTemplate::new(200).set_body_json(envelope(json!({
            "id": "c1", "head": "h2", "reverted": ["mods/a.pw.toml"]
        }))))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/api/v1/stacks/survival/changes/c1/publish"))
        .and(body_json(json!({ "expectedHead": "h2" })))
        .respond_with(ResponseTemplate::new(200).set_body_json(envelope(json!({
            "change": { "id": "c1" }, "commit": "m1"
        }))))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/api/v1/stacks/survival/changes/c1/restack"))
        .and(body_json(json!({})))
        .respond_with(ResponseTemplate::new(200).set_body_json(envelope(json!({
            "id": "c1", "head": "h3"
        }))))
        .expect(1)
        .mount(&server)
        .await;
    let c = client(&server);
    let paths = vec!["mods/a.pw.toml".to_string()];
    assert_eq!(
        c.change_revert(&jwt(), "survival", "c1", &paths, "h1")
            .await
            .unwrap(),
        "h2"
    );
    assert_eq!(
        c.change_publish(&jwt(), "survival", "c1", "h2")
            .await
            .unwrap(),
        "m1"
    );
    assert_eq!(
        c.change_restack(&jwt(), "survival", "c1").await.unwrap(),
        "h3"
    );
}

#[tokio::test]
async fn deploy_modpack_now_or_at_next_restart() {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/api/v1/stacks/survival/sources/deploy"))
        .and(query_param("apply", "next-restart"))
        .and(body_json(json!({ "modpack": { "commit": "m1" } })))
        .respond_with(ResponseTemplate::new(200).set_body_json(envelope(json!({
            "message": "ok", "changed": true, "result": "pending", "playersWarned": false, "sources": {}
        }))))
        .expect(1)
        .mount(&server)
        .await;
    let c = client(&server);
    assert_eq!(
        c.deploy_modpack(&jwt(), "survival", "m1", Apply::NextRestart)
            .await
            .unwrap(),
        "pending"
    );
    let now = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/api/v1/stacks/survival/sources/deploy"))
        .and(body_json(json!({ "modpack": { "commit": "m1" } })))
        .respond_with(ResponseTemplate::new(200).set_body_json(envelope(json!({
            "message": "ok", "changed": true, "result": "applied", "playersWarned": true, "sources": {}
        }))))
        .expect(1)
        .mount(&now)
        .await;
    assert_eq!(
        client(&now)
            .deploy_modpack(&jwt(), "survival", "m1", Apply::Now)
            .await
            .unwrap(),
        "applied"
    );
    let requests = now.received_requests().await.unwrap();
    assert_eq!(requests[0].url.query(), None, "now sends no apply query");
}

#[tokio::test]
async fn invite_read_and_turned_on() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/api/v1/stacks/survival/invite"))
        .respond_with(ResponseTemplate::new(200).set_body_json(envelope(json!({
            "enabled": false, "language": "en"
        }))))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("PUT"))
        .and(path("/api/v1/stacks/survival/invite"))
        .and(body_json(json!({ "enabled": true })))
        .respond_with(ResponseTemplate::new(200).set_body_json(envelope(json!({
            "enabled": true, "token": "t", "url": "https://play.example.com/tok"
        }))))
        .expect(1)
        .mount(&server)
        .await;
    let c = client(&server);
    let before = c.invite(&jwt(), "survival").await.unwrap();
    assert!(!before.enabled);
    assert_eq!(before.url, None);
    let after = c.enable_invite(&jwt(), "survival").await.unwrap();
    assert!(after.enabled);
    assert_eq!(after.url.as_deref(), Some("https://play.example.com/tok"));
}

#[tokio::test]
async fn a_stack_name_stays_one_segment() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/api/v1/stacks/a%2Fb/mods"))
        .respond_with(ResponseTemplate::new(200).set_body_json(envelope(json!({
            "commit": BASE, "mods": []
        }))))
        .expect(1)
        .mount(&server)
        .await;
    client(&server).pack_mods(&jwt(), "a/b").await.unwrap();
    assert!(client(&server).pack_mods(&jwt(), "..").await.is_err());
}
