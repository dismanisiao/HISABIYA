mod access;
mod contacts;
mod database;
mod expenses;
mod inventory;
mod ledger;
mod payments;
mod periods;
mod purchases;
mod reports;
mod sales;
mod stock_changes;
use tauri::Manager;

fn typed(
    handler: impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool,
) -> impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool {
    handler
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let role = access::Role::current();
    let dispatch = typed(tauri::generate_handler![
        ledger::ledger,
        periods::review_books,
        periods::add_year,
        periods::close_year,
        payments::payment_register,
        payments::post_payment,
        sales::post_sale,
        sales::sales_summary,
        sales::sales_history,
        purchases::post_purchase,
        purchases::purchase_history,
        contacts::list_contacts,
        contacts::save_contact,
        inventory::products,
        inventory::create_product,
        inventory::stock_value,
        stock_changes::post_stock_change,
        stock_changes::add_product_unit,
        stock_changes::stock_options,
        reports::trial_balance,
        reports::sme::sme_statements,
        reports::sme::map_sme_account,
        ledger::create_account,
        expenses::record_expense,
        ledger::post_entry
    ]);
    tauri::Builder::default()
        .invoke_handler(move |request| {
            if !role.allows(request.message.command()) {
                request
                    .resolver
                    .reject("Your desktop role does not allow this action.");
                return true;
            }
            dispatch(request)
        })
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            // Finish migrations before the UI can request business data.
            let directory = app.path().app_local_data_dir()?;
            let pool = tauri::async_runtime::block_on(database::open(&directory))?;
            app.manage(pool);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
