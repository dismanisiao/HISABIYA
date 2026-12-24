//! Active local HISABIYA document and native file lifecycle commands.
use crate::database;
use serde::Serialize;
use sqlx::SqlitePool;
use std::{
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::State;

struct Active {
    pool: SqlitePool,
    path: PathBuf,
}
pub(crate) struct WorkspaceDb {
    active: Mutex<Active>,
    config_dir: PathBuf,
}

#[derive(Clone, Serialize)]
pub(crate) struct WorkspaceInfo {
    name: String,
    path: String,
    portable: bool,
}

impl WorkspaceDb {
    pub(crate) async fn open(config_dir: &Path) -> Result<Self, String> {
        std::fs::create_dir_all(config_dir).map_err(|e| e.to_string())?;
        let remembered = config_dir.join("active-workspace.txt");
        let legacy = config_dir.join("hisabiya.sqlite3");
        if let Ok(path) = std::fs::read_to_string(&remembered) {
            let path = PathBuf::from(path.trim());
            if path.is_file() && path.extension().is_some_and(|ext| ext == "hisabiya") {
                if let Ok(pool) = database::open_existing_file(&path).await {
                    return Ok(Self {
                        active: Mutex::new(Active { pool, path }),
                        config_dir: config_dir.to_owned(),
                    });
                }
            }
        }
        let pool = database::open(config_dir)
            .await
            .map_err(|e| e.to_string())?;
        Ok(Self {
            active: Mutex::new(Active { pool, path: legacy }),
            config_dir: config_dir.to_owned(),
        })
    }

    pub(crate) fn pool(&self) -> Result<SqlitePool, String> {
        self.active
            .lock()
            .map(|active| active.pool.clone())
            .map_err(|_| "Workspace state is unavailable.".into())
    }

    pub(crate) fn info(&self) -> Result<WorkspaceInfo, String> {
        let active = self
            .active
            .lock()
            .map_err(|_| "Workspace state is unavailable.")?;
        Ok(WorkspaceInfo {
            name: active
                .path
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned(),
            path: active.path.to_string_lossy().into_owned(),
            portable: active.path.extension().is_some_and(|ext| ext == "hisabiya"),
        })
    }

    async fn activate(&self, path: PathBuf, pool: SqlitePool) -> Result<WorkspaceInfo, String> {
        std::fs::write(
            self.config_dir.join("active-workspace.txt"),
            path.to_string_lossy().as_bytes(),
        )
        .map_err(|e| format!("Could not remember this workspace: {e}"))?;
        let old = {
            let mut active = self
                .active
                .lock()
                .map_err(|_| "Workspace state is unavailable.")?;
            let old = std::mem::replace(&mut active.pool, pool);
            active.path = path;
            old
        };
        old.close().await;
        self.info()
    }
}

fn with_extension(path: &str) -> Result<PathBuf, String> {
    let mut path = PathBuf::from(path);
    if path.as_os_str().is_empty() {
        return Err("Choose a workspace file name.".into());
    }
    match path.extension().and_then(|ext| ext.to_str()) {
        None => {
            path.set_extension("hisabiya");
        }
        Some("hisabiya") => {}
        _ => return Err("HISABIYA workspace files must use the .hisabiya extension.".into()),
    }
    Ok(path)
}

#[tauri::command]
pub(crate) fn workspace_info(state: State<'_, WorkspaceDb>) -> Result<WorkspaceInfo, String> {
    state.info()
}

#[tauri::command]
pub(crate) async fn create_workspace_file(
    state: State<'_, WorkspaceDb>,
    path: String,
) -> Result<WorkspaceInfo, String> {
    let path = with_extension(&path)?;
    let pool = database::create_file(&path).await?;
    state.activate(path, pool).await
}

#[tauri::command]
pub(crate) async fn open_workspace_file(
    state: State<'_, WorkspaceDb>,
    path: String,
) -> Result<WorkspaceInfo, String> {
    let path = PathBuf::from(path);
    if path.extension().is_none_or(|ext| ext != "hisabiya") {
        return Err("Choose a .hisabiya workspace file.".into());
    }
    let pool = database::open_existing_file(&path).await?;
    state.activate(path, pool).await
}

#[tauri::command]
pub(crate) async fn save_workspace_as(
    state: State<'_, WorkspaceDb>,
    path: String,
) -> Result<WorkspaceInfo, String> {
    let path = with_extension(&path)?;
    database::save_copy(&state.pool()?, &path).await?;
    let pool = database::open_existing_file(&path).await?;
    state.activate(path, pool).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn extension_is_added_but_other_extensions_are_rejected() {
        assert_eq!(
            with_extension("/tmp/Books").unwrap(),
            PathBuf::from("/tmp/Books.hisabiya")
        );
        assert!(with_extension("/tmp/Books.sqlite").is_err());
    }

    #[test]
    fn selected_workspace_is_reopened_after_app_restart() {
        tauri::async_runtime::block_on(async {
            let root = std::env::temp_dir()
                .join(format!("hisabiya-workspace-state-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            std::fs::create_dir_all(&root).unwrap();
            let state = WorkspaceDb::open(&root).await.unwrap();
            let file = root.join("Books.hisabiya");
            let pool = database::create_file(&file).await.unwrap();
            sqlx::query("INSERT INTO businesses(name) VALUES ('Remembered shop')")
                .execute(&pool)
                .await
                .unwrap();
            state.activate(file.clone(), pool).await.unwrap();
            drop(state);
            let reopened = WorkspaceDb::open(&root).await.unwrap();
            assert_eq!(reopened.info().unwrap().name, "Books.hisabiya");
            let pool = reopened.pool().unwrap();
            let name: String =
                sqlx::query_scalar("SELECT name FROM businesses WHERE name='Remembered shop'")
                    .fetch_one(&pool)
                    .await
                    .unwrap();
            assert_eq!(name, "Remembered shop");
            pool.close().await;
            std::fs::remove_dir_all(root).unwrap();
        });
    }
}
